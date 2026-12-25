//! Redis holds what may be lost: the pulse of the room, who is online, and a
//! copy of recent chat. When it is away the show goes on and each instance only
//! hears its own guests.

use std::collections::HashMap;
use std::future::Future;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use futures_util::StreamExt;
use ohlalalune_contracts::pulse::PulseContribution;
use ohlalalune_contracts::redis as names;
use ohlalalune_shared::circuit_breaker::{CircuitBreaker, CircuitSettings};
use ohlalalune_shared::retry::Backoff;
use realtime_application::events::ChatEntry;
use realtime_application::ports::{
    Attendee, Audience, ChatArchive, Contribution, InstanceReporter, Presence, PresenceUnavailable,
    PulseTopology,
};
use realtime_application::statistics::InstanceStatus;
use realtime_domain::{Identifier, Milliseconds};
use redis::aio::{ConnectionManager, ConnectionManagerConfig, PubSubSink, PubSubStream};
use redis::{Client, Cmd, Pipeline, RedisError, RedisResult};
use tokio::sync::mpsc;

use crate::mapping::{chat_to_contract, contribution_to_contract, contribution_to_domain};

const CALL_TIMEOUT: Duration = Duration::from_secs(1);
const CIRCUIT: CircuitSettings = CircuitSettings {
    failures_to_open: 3,
    stay_open_for: Duration::from_secs(2),
    call_timeout: CALL_TIMEOUT,
};
const RECONNECT: Backoff = Backoff {
    first: Duration::from_millis(200),
    longest: Duration::from_secs(5),
};

/// Commands waiting to be sent, and how many travel together.
const WRITE_QUEUE: usize = 4_096;
const WRITE_BATCH: usize = 256;
const PRESENCE_BATCH: usize = 500;
/// Contributions waiting for one room. Losing some is harmless.
const ROOM_QUEUE: usize = 256;
const JOIN_QUEUE: usize = 1_024;
const LOOK_FOR_CLOSED_ROOMS_EVERY: Duration = Duration::from_secs(30);

const KEEP_CHAT_SECONDS: u64 = 30 * 60;
const KEEP_PRESENCE_SECONDS: i64 = 60 * 60;

pub struct RedisStore {
    client: Client,
    connection: ConnectionManager,
    circuit: CircuitBreaker,
    writes: mpsc::Sender<Cmd>,
    joins: mpsc::Sender<Joining>,
}

struct Joining {
    show_id: Identifier,
    room: mpsc::Sender<Arc<Contribution>>,
}

/// The work behind the store: run both parts for as long as the store is used.
pub struct RedisTasks {
    client: Client,
    connection: ConnectionManager,
    instance_id: Identifier,
    writes: mpsc::Receiver<Cmd>,
    joins: mpsc::Receiver<Joining>,
}

/// Prepares the store. Succeeds without Redis; it is found once it is there.
pub fn connect(url: &str, instance_id: Identifier) -> RedisResult<(RedisStore, RedisTasks)> {
    let client = Client::open(url)?;
    let configuration = ConnectionManagerConfig::new()
        .set_connection_timeout(Some(CALL_TIMEOUT))
        .set_response_timeout(Some(CALL_TIMEOUT))
        .set_number_of_retries(1);
    let connection = ConnectionManager::new_lazy_with_config(client.clone(), configuration)?;
    let (writes, write_receiver) = mpsc::channel(WRITE_QUEUE);
    let (joins, join_receiver) = mpsc::channel(JOIN_QUEUE);
    let store = RedisStore {
        client: client.clone(),
        connection: connection.clone(),
        circuit: CircuitBreaker::new(CIRCUIT),
        writes,
        joins,
    };
    Ok((
        store,
        RedisTasks {
            client,
            connection,
            instance_id,
            writes: write_receiver,
            joins: join_receiver,
        },
    ))
}

impl RedisTasks {
    pub async fn run(self) {
        tokio::join!(
            write(self.connection, self.writes),
            listen(self.client, self.instance_id, self.joins)
        );
    }
}

/// Sends whatever has gathered while the previous batch was on its way, so the
/// busier the room, the larger the batches.
async fn write(mut connection: ConnectionManager, mut writes: mpsc::Receiver<Cmd>) {
    let circuit = CircuitBreaker::new(CIRCUIT);
    let mut batch = Vec::with_capacity(WRITE_BATCH);
    while writes.recv_many(&mut batch, WRITE_BATCH).await > 0 {
        let mut pipeline = Pipeline::with_capacity(batch.len());
        for command in batch.drain(..) {
            pipeline.add_command(command).ignore();
        }
        if let Err(error) = circuit.call(pipeline.exec_async(&mut connection)).await {
            tracing::debug!(%error, "writes to Redis were lost");
        }
    }
}

async fn listen(client: Client, instance_id: Identifier, mut joins: mpsc::Receiver<Joining>) {
    let mut rooms = Rooms::default();
    let mut attempt = 0;
    loop {
        let connecting = tokio::time::timeout(CALL_TIMEOUT, client.get_async_pubsub()).await;
        if let Ok(Ok(subscription)) = connecting {
            attempt = 0;
            let (sink, stream) = subscription.split();
            match rooms.follow(sink, stream, &mut joins, &instance_id).await {
                Ok(()) => return, // the store is gone
                Err(error) => tracing::warn!(%error, "instances cannot hear each other"),
            }
        } else {
            tracing::warn!("Redis is not reachable; instances cannot hear each other");
        }
        tokio::time::sleep(RECONNECT.delay(attempt)).await;
        attempt = attempt.saturating_add(1);
    }
}

/// The rooms of this instance by channel name.
#[derive(Default)]
struct Rooms(HashMap<String, mpsc::Sender<Arc<Contribution>>>);

fn lost_connection() -> RedisError {
    std::io::Error::from(std::io::ErrorKind::ConnectionReset).into()
}

/// A connection that no longer answers is as good as lost.
async fn in_time(call: impl Future<Output = RedisResult<()>>) -> RedisResult<()> {
    tokio::time::timeout(CALL_TIMEOUT, call)
        .await
        .unwrap_or_else(|_| Err(std::io::Error::from(std::io::ErrorKind::TimedOut).into()))
}

impl Rooms {
    async fn follow(
        &mut self,
        mut sink: PubSubSink,
        mut stream: PubSubStream,
        joins: &mut mpsc::Receiver<Joining>,
        instance_id: &Identifier,
    ) -> RedisResult<()> {
        let channels: Vec<_> = self.0.keys().cloned().collect();
        if !channels.is_empty() {
            in_time(sink.subscribe(channels)).await?;
        }
        let mut cleaning = tokio::time::interval(LOOK_FOR_CLOSED_ROOMS_EVERY);
        loop {
            tokio::select! {
                joining = joins.recv() => {
                    let Some(joining) = joining else { return Ok(()) };
                    let channel = names::pulse_channel(&joining.show_id);
                    // Remembered first: if subscribing fails, the next connection does it.
                    self.0.insert(channel.clone(), joining.room);
                    in_time(sink.subscribe(channel)).await?;
                }
                message = stream.next() => {
                    let message = message.ok_or_else(lost_connection)?;
                    self.deliver(&message, instance_id);
                }
                _ = cleaning.tick() => {
                    let closed: Vec<_> =
                        self.0.iter().filter(|(_, room)| room.is_closed()).map(|(name, _)| name.clone()).collect();
                    for channel in closed {
                        self.0.remove(&channel);
                        in_time(sink.unsubscribe(channel)).await?;
                    }
                }
            }
        }
    }

    fn deliver(&self, message: &redis::Msg, own_id: &Identifier) {
        let Some(room) = self.0.get(message.get_channel_name()) else {
            return;
        };
        match serde_json::from_slice::<PulseContribution>(message.get_payload_bytes()) {
            Ok(contribution) if contribution.instance_id == **own_id => {}
            Ok(contribution) => _ = room.try_send(Arc::new(contribution_to_domain(contribution))),
            Err(error) => tracing::warn!(%error, "a contribution was not understood"),
        }
    }
}

/// Everybody in the show, wherever they are connected. Only this service uses it.
fn audience_key(show_id: &str) -> String {
    format!("audience:{{{show_id}}}")
}

/// Those of the audience who are simulated.
fn companions_key(show_id: &str) -> String {
    format!("companions:{{{show_id}}}")
}

impl RedisStore {
    /// For the metrics page.
    pub fn is_available(&self) -> bool {
        !self.circuit.is_open()
    }

    pub fn client(&self) -> &Client {
        &self.client
    }

    fn submit(&self, command: Cmd) {
        // A full queue means Redis is away or too slow. All of this may be lost.
        let _ = self.writes.try_send(command);
    }

    fn submit_json(&self, value: serde_json::Result<String>, command: impl FnOnce(String) -> Cmd) {
        if let Ok(value) = value {
            self.submit(command(value));
        }
    }
}

impl PulseTopology for RedisStore {
    fn publish(&self, contribution: Contribution) {
        let channel = names::pulse_channel(&contribution.show_id);
        self.submit_json(
            serde_json::to_string(&contribution_to_contract(&contribution)),
            |json| Cmd::publish(channel, json),
        );
    }

    fn join(&self, show_id: &Identifier) -> mpsc::Receiver<Arc<Contribution>> {
        let (room, receiver) = mpsc::channel(ROOM_QUEUE);
        if self
            .joins
            .try_send(Joining {
                show_id: show_id.clone(),
                room,
            })
            .is_err()
        {
            tracing::warn!(%show_id, "the room cannot hear other instances");
        }
        receiver
    }
}

#[async_trait]
impl Presence for RedisStore {
    async fn refresh(
        &self,
        show_id: &Identifier,
        guests: Vec<Attendee>,
        expires_at: Milliseconds,
    ) -> Result<(), PresenceUnavailable> {
        // In pieces, so one large room does not hold up everybody else in Redis.
        for batch in guests.chunks(PRESENCE_BATCH) {
            let mut by_key: HashMap<String, Vec<(Milliseconds, &str)>> = HashMap::new();
            for attendee in batch {
                let keys = [
                    Some(names::presence_key(show_id, &attendee.area_id)),
                    Some(audience_key(show_id)),
                    attendee.is_companion.then(|| companions_key(show_id)),
                ];
                for key in keys.into_iter().flatten() {
                    let members = by_key.entry(key).or_default();
                    members.push((expires_at, &attendee.guest_id));
                }
            }
            let mut pipeline = Pipeline::new();
            for (key, members) in by_key {
                pipeline
                    .zadd_multiple(&key, &members)
                    .ignore()
                    .expire(&key, KEEP_PRESENCE_SECONDS)
                    .ignore();
            }
            let mut connection = self.connection.clone();
            self.circuit
                .call(pipeline.exec_async(&mut connection))
                .await
                .map_err(|_| PresenceUnavailable)?;
        }
        Ok(())
    }

    async fn count(&self, show_id: &Identifier, now: Milliseconds) -> Result<Audience, PresenceUnavailable> {
        let keys = [audience_key(show_id), companions_key(show_id)];
        let mut pipeline = Pipeline::new();
        for key in &keys {
            pipeline.zrembyscore(key, "-inf", now).ignore().zcard(key);
        }
        let mut connection = self.connection.clone();
        let query = pipeline.query_async::<(u64, u64)>(&mut connection);
        self.circuit
            .call(query)
            .await
            .map(|(total, companions)| Audience { total, companions })
            .map_err(|_| PresenceUnavailable)
    }
}

impl ChatArchive for RedisStore {
    fn keep(&self, show_id: &Identifier, entry: &ChatEntry) {
        let archived = names::ArchivedChat {
            show_id: show_id.to_string(),
            entry: chat_to_contract(entry),
        };
        let key = names::archived_chat_key(&entry.message_id);
        self.submit_json(serde_json::to_string(&archived), |json| {
            Cmd::set_ex(key, json, KEEP_CHAT_SECONDS)
        });
    }
}

#[async_trait]
impl InstanceReporter for RedisStore {
    async fn report(&self, status: InstanceStatus) {
        let reported = names::InstanceStatus {
            instance_id: status.instance_id.to_string(),
            connections: status.connections,
            messages_per_second: status.messages_per_second,
            drift_p95_milliseconds: u64::try_from(status.drift_p95).unwrap_or(0),
            load_level: status.load_level,
            reported_at_milliseconds: status.reported_at,
        };
        self.submit_json(serde_json::to_string(&reported), |json| {
            Cmd::hset(names::INSTANCES_KEY, reported.instance_id.clone(), json)
        });
    }
}
