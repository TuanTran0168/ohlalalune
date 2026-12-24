//! The WebSocket endpoint: turns bytes into commands, frames into bytes, and
//! protects the room from connections that are slow, silent or too loud.

use std::ops::ControlFlow;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed};
use std::sync::Arc;
use std::time::Duration;

use axum::extract::ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;
use bytes::Bytes;
use ohlalalune_contracts::websocket::ClientMessage;
use realtime_application::events::{ErrorKind, Frame, ServerEvent};
use realtime_application::ports::AdmissionVerifier;
use realtime_application::{JoinError, Lounge, Session};
use realtime_domain::gestures::{RateLimit, TokenBucket};
use realtime_domain::load::LoadLevel;
use tokio::time::{timeout, Instant};

use crate::mapping::command_to_domain;

const LARGEST_MESSAGE: usize = 2_048;
const AUTHENTICATE_WITHIN: Duration = Duration::from_secs(5);
const SEND_WITHIN: Duration = Duration::from_secs(10);
const PING_EVERY: Duration = Duration::from_secs(20);
const SILENT_FOR_TOO_LONG: Duration = Duration::from_secs(50);
/// Far above what the lounge sends; only a broken or hostile client gets here.
const MESSAGE_LIMIT: RateLimit = RateLimit {
    count: 40,
    per: 1_000,
};
/// Connections that have not said who they are yet.
const MOST_STRANGERS: usize = 2_000;

/// Close codes from 4000 on are free for applications.
const CLOSE_REFUSED: u16 = 4_000;
const CLOSE_GOING_AWAY: u16 = 1_001;

pub struct LiveServer {
    lounge: Arc<Lounge>,
    verifier: Arc<dyn AdmissionVerifier>,
    is_leaving: AtomicBool,
    is_draining: AtomicBool,
    strangers: AtomicUsize,
}

impl LiveServer {
    pub fn new(lounge: Arc<Lounge>, verifier: Arc<dyn AdmissionVerifier>) -> Arc<Self> {
        Arc::new(Self {
            lounge,
            verifier,
            is_leaving: AtomicBool::new(false),
            is_draining: AtomicBool::new(false),
            strangers: AtomicUsize::new(0),
        })
    }

    /// Reports "not ready" while still letting guests in, so the load balancer
    /// has time to notice before anybody is turned away.
    pub fn stop_advertising(&self) {
        self.is_leaving.store(true, Relaxed);
    }

    /// Turns new guests away. Guests who are here stay until they leave.
    pub fn drain(&self) {
        self.is_draining.store(true, Relaxed);
    }

    pub fn router(self: &Arc<Self>) -> Router {
        Router::new()
            .route("/live", get(upgrade))
            .with_state(self.clone())
    }

    /// Whether the load balancer should send guests here.
    pub fn is_ready(&self) -> bool {
        !self.is_leaving.load(Relaxed) && self.is_accepting()
    }

    fn is_accepting(&self) -> bool {
        !self.is_draining.load(Relaxed) && self.lounge.load.level() < LoadLevel::Full
    }
}

/// Counts a connection until it has said who it is.
struct Stranger<'server>(&'server AtomicUsize);

impl Drop for Stranger<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Relaxed);
    }
}

async fn upgrade(State(server): State<Arc<LiveServer>>, request: WebSocketUpgrade) -> Response {
    if !server.is_accepting() || server.strangers.load(Relaxed) >= MOST_STRANGERS {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    }
    request
        .max_message_size(LARGEST_MESSAGE)
        .max_frame_size(LARGEST_MESSAGE)
        .on_upgrade(move |socket| async move { serve(&server, socket).await })
}

async fn serve(server: &LiveServer, mut socket: WebSocket) {
    match greet(server, &mut socket).await {
        Ok(session) => converse(server, socket, session).await,
        Err(Some(kind)) => refuse(server, &mut socket, kind).await,
        Err(None) => {}
    }
}

/// Lets a guest in, or says why not. `None` means the connection is gone.
async fn greet(server: &LiveServer, socket: &mut WebSocket) -> Result<Session, Option<ErrorKind>> {
    server.strangers.fetch_add(1, Relaxed);
    let stranger = Stranger(&server.strangers);
    let first = timeout(AUTHENTICATE_WITHIN, socket.recv())
        .await
        .map_err(|_| Some(ErrorKind::Unauthenticated))?;
    let Some(Ok(Message::Text(text))) = first else {
        return Err(None);
    };
    let Ok(ClientMessage::Authenticate { admission_token }) = serde_json::from_str(&text) else {
        return Err(Some(ErrorKind::Unauthenticated));
    };
    let admission = server
        .verifier
        .verify(&admission_token)
        .map_err(|_| Some(ErrorKind::Unauthenticated))?;
    drop(stranger);
    let (session, welcome) = server.lounge.join_when_known(admission).await.map_err(|error| {
        Some(match error {
            JoinError::ShowNotFound => ErrorKind::ShowNotFound,
            JoinError::TooManyConnections => ErrorKind::TooManyConnections,
        })
    })?;
    let services = &server.lounge.services;
    let frame = services.encoder.encode(&welcome, services.clock.now());
    if send(server, socket, frame).await.is_break() {
        return Err(None);
    }
    Ok(session)
}

async fn converse(server: &LiveServer, mut socket: WebSocket, mut session: Session) {
    let clock = &server.lounge.services.clock;
    let mut allowance = TokenBucket::new(MESSAGE_LIMIT, clock.now());
    let mut ping = tokio::time::interval_at(Instant::now() + PING_EVERY, PING_EVERY);
    let mut heard_at = Instant::now();
    loop {
        let flow = tokio::select! {
            frame = session.next_frame() => match frame {
                Some(frame) => send(server, &mut socket, frame).await,
                None => return close(&mut socket, CLOSE_GOING_AWAY).await,
            },
            message = socket.recv() => {
                heard_at = Instant::now();
                match message {
                    Some(Ok(message)) if !allowance.try_take(clock.now()) => {
                        drop(message);
                        return refuse(server, &mut socket, ErrorKind::InvalidMessage).await;
                    }
                    Some(Ok(Message::Text(text))) => match understand(&text) {
                        Some(command) => match session.handle(command) {
                            Some(answer) => send(server, &mut socket, answer).await,
                            None => ControlFlow::Continue(()),
                        },
                        None => return refuse(server, &mut socket, ErrorKind::InvalidMessage).await,
                    },
                    // Pings are answered by the library.
                    Some(Ok(Message::Ping(_) | Message::Pong(_))) => ControlFlow::Continue(()),
                    Some(Ok(Message::Binary(_))) => {
                        return refuse(server, &mut socket, ErrorKind::InvalidMessage).await;
                    }
                    Some(Ok(Message::Close(_))) => {
                        // The library answers a goodbye while it waits for the next
                        // message. Without the answer the browser keeps waiting.
                        let _ = timeout(SEND_WITHIN, socket.recv()).await;
                        return;
                    }
                    None => return,
                    Some(Err(error)) => {
                        tracing::debug!(%error, "a connection broke");
                        return refuse(server, &mut socket, ErrorKind::MessageTooLarge).await;
                    }
                }
            }
            _ = ping.tick() => {
                if heard_at.elapsed() > SILENT_FOR_TOO_LONG {
                    return;
                }
                deliver(&mut socket, Message::Ping(Bytes::new())).await
            }
        };
        if flow.is_break() {
            return;
        }
    }
}

fn understand(text: &str) -> Option<realtime_application::events::ClientCommand> {
    command_to_domain(serde_json::from_str(text).ok()?)
}

async fn send(server: &LiveServer, socket: &mut WebSocket, frame: Frame) -> ControlFlow<()> {
    if frame.is_empty() {
        return ControlFlow::Continue(());
    }
    let Ok(text) = frame.try_into() else {
        return ControlFlow::Continue(());
    };
    server.lounge.statistics.frames_sent.increase();
    deliver(socket, Message::Text(text)).await
}

/// A guest whose network takes nothing for this long is let go. They only hold
/// up themselves until then.
async fn deliver(socket: &mut WebSocket, message: Message) -> ControlFlow<()> {
    match timeout(SEND_WITHIN, socket.send(message)).await {
        Ok(Ok(())) => ControlFlow::Continue(()),
        _ => ControlFlow::Break(()),
    }
}

async fn refuse(server: &LiveServer, socket: &mut WebSocket, kind: ErrorKind) {
    let services = &server.lounge.services;
    let frame = services
        .encoder
        .encode(&ServerEvent::Error(kind), services.clock.now());
    if send(server, socket, frame).await.is_continue() {
        close(socket, CLOSE_REFUSED).await;
    }
}

async fn close(socket: &mut WebSocket, code: u16) {
    let _ = deliver(
        socket,
        Message::Close(Some(CloseFrame {
            code,
            reason: "".into(),
        })),
    )
    .await;
}
