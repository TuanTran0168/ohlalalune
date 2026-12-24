use std::sync::atomic::{AtomicI64, Ordering::Relaxed};
use std::time::Duration;

use realtime_domain::load::{LoadLevel, LoadPolicy};
use realtime_domain::Milliseconds;
use tokio::sync::watch;

use crate::ports::Clock;
use crate::statistics::Statistics;

const EVALUATE_EVERY: Duration = Duration::from_secs(1);

/// Rooms report how late their pulse was; everybody can read the level that
/// follows from it.
#[derive(Debug)]
pub struct LoadMonitor {
    worst_lateness: AtomicI64,
    level: watch::Sender<LoadLevel>,
    maximum_connections: u64,
}

impl LoadMonitor {
    pub fn new(maximum_connections: u64) -> Self {
        let (level, _) = watch::channel(LoadLevel::Normal);
        Self {
            worst_lateness: AtomicI64::new(0),
            level,
            maximum_connections,
        }
    }

    pub fn report_lateness(&self, lateness: Milliseconds) {
        self.worst_lateness.fetch_max(lateness, Relaxed);
    }

    pub fn level(&self) -> LoadLevel {
        *self.level.borrow()
    }

    pub fn subscribe(&self) -> watch::Receiver<LoadLevel> {
        self.level.subscribe()
    }

    pub async fn run(&self, statistics: &Statistics, clock: &dyn Clock) {
        let mut policy = LoadPolicy::default();
        let mut ticker = tokio::time::interval(EVALUATE_EVERY);
        loop {
            ticker.tick().await;
            let lateness = self.worst_lateness.swap(0, Relaxed);
            let level = policy.evaluate(
                lateness,
                statistics.connections.value(),
                self.maximum_connections,
                clock.now(),
            );
            let is_changed = self
                .level
                .send_if_modified(|current| std::mem::replace(current, level) != level);
            if is_changed {
                tracing::warn!(?level, lateness, "the load level changed");
            }
        }
    }
}
