//! Health and metrics, on a port of their own that is never public.

use std::fmt::Write as _;
use std::sync::Arc;

use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::get;
use axum::Router;
use realtime_application::statistics::DRIFT_LIMITS;
use realtime_application::Lounge;

use crate::kafka::{DeliveryReport, StateReader};
use crate::live::LiveServer;
use crate::redis::RedisStore;

#[derive(Clone)]
pub struct Operations {
    pub lounge: Arc<Lounge>,
    pub live: Arc<LiveServer>,
    pub reader: Arc<StateReader>,
    pub redis: Arc<RedisStore>,
    pub deliveries: DeliveryReport,
}

impl Operations {
    pub fn router(self) -> Router {
        Router::new()
            .route("/livez", get(|| async { StatusCode::NO_CONTENT }))
            .route("/readyz", get(is_ready))
            .route("/metrics", get(metrics))
            .with_state(self)
    }
}

/// Redis is not asked: without it the room is quieter, but it is still a room.
async fn is_ready(State(operations): State<Operations>) -> StatusCode {
    if operations.reader.is_caught_up() && operations.live.is_accepting() {
        StatusCode::NO_CONTENT
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    }
}

async fn metrics(State(operations): State<Operations>) -> String {
    let statistics = &operations.lounge.statistics;
    let mut page = String::new();
    let mut write = |kind: &str, name: &str, help: &str, value: u64| {
        let _ = write!(
            page,
            "# HELP realtime_{name} {help}\n# TYPE realtime_{name} {kind}\nrealtime_{name} {value}\n"
        );
    };
    write(
        "gauge",
        "connections",
        "Guests connected to this instance.",
        statistics.connections.value(),
    );
    write(
        "gauge",
        "load_level",
        "0 is normal, 3 is full.",
        operations.lounge.load.level() as u64,
    );
    write(
        "gauge",
        "redis_available",
        "Whether Redis answers.",
        operations.redis.is_available().into(),
    );
    let counters = [
        (
            "frames_sent_total",
            "Messages sent to browsers.",
            statistics.frames_sent.value(),
        ),
        (
            "commands_received_total",
            "Messages received from browsers.",
            statistics.commands_received.value(),
        ),
        (
            "gestures_dropped_total",
            "Gestures over the limit or at the wrong time.",
            statistics.gestures_dropped.value(),
        ),
        (
            "chat_accepted_total",
            "Chat messages accepted.",
            statistics.chat_accepted.value(),
        ),
        (
            "chat_rejected_total",
            "Chat messages refused.",
            statistics.chat_rejected.value(),
        ),
        (
            "corrections_total",
            "Players that were moved back in time.",
            statistics.corrections.value(),
        ),
        (
            "slow_guests_dropped_total",
            "Guests who did not read fast enough.",
            statistics.slow_guests_dropped.value(),
        ),
        (
            "messages_lost_total",
            "Messages that never reached Kafka.",
            operations.deliveries.failures(),
        ),
    ];
    for (name, help, value) in counters {
        write("counter", name, help, value);
    }
    write_drift(&mut page, &statistics.drift_counts());
    page
}

fn write_drift(page: &mut String, counts: &[u64]) {
    const NAME: &str = "realtime_playback_drift_seconds";
    let _ = writeln!(
        page,
        "# HELP {NAME} How far guests are from the show.\n# TYPE {NAME} histogram"
    );
    let mut seen = 0;
    for (index, count) in counts.iter().enumerate() {
        seen += count;
        let limit = DRIFT_LIMITS
            .get(index)
            .map_or("+Inf".to_owned(), |limit| (*limit as f64 / 1_000.0).to_string());
        let _ = writeln!(page, "{NAME}_bucket{{le=\"{limit}\"}} {seen}");
    }
    let _ = writeln!(page, "{NAME}_count {seen}");
}
