//! Counters that thousands of tasks may raise at once without waiting.

use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

use realtime_domain::{Identifier, Milliseconds};

/// Upper limits, in milliseconds, of the drift buckets. A last bucket without a
/// limit follows.
pub const DRIFT_LIMITS: [Milliseconds; 8] = [50, 100, 250, 500, 1_000, 1_500, 3_000, 10_000];

#[derive(Debug, Default)]
pub struct Counter(AtomicU64);

impl Counter {
    pub fn increase(&self) {
        self.0.fetch_add(1, Relaxed);
    }

    pub fn decrease(&self) {
        self.0.fetch_sub(1, Relaxed);
    }

    pub fn value(&self) -> u64 {
        self.0.load(Relaxed)
    }
}

#[derive(Debug, Default)]
pub struct Statistics {
    pub connections: Counter,
    pub frames_sent: Counter,
    pub commands_received: Counter,
    pub gestures_dropped: Counter,
    pub chat_accepted: Counter,
    pub chat_rejected: Counter,
    pub corrections: Counter,
    pub slow_guests_dropped: Counter,
    drift: [Counter; DRIFT_LIMITS.len() + 1],
}

impl Statistics {
    pub fn record_drift(&self, drift: Milliseconds) {
        let bucket = DRIFT_LIMITS.partition_point(|limit| *limit < drift.abs());
        self.drift[bucket].increase();
    }

    /// Reports seen so far in every drift bucket.
    pub fn drift_counts(&self) -> [u64; DRIFT_LIMITS.len() + 1] {
        std::array::from_fn(|index| self.drift[index].value())
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct InstanceStatus {
    pub instance_id: Identifier,
    pub connections: u64,
    pub messages_per_second: f64,
    pub drift_p95: Milliseconds,
    pub load_level: u8,
    pub reported_at: Milliseconds,
}

/// Turns ever-growing counters into the numbers of the last few seconds.
#[derive(Debug, Default)]
pub struct StatusWindow {
    frames: u64,
    drift: [u64; DRIFT_LIMITS.len() + 1],
    started_at: Milliseconds,
}

const PERCENT: u64 = 95;

impl StatusWindow {
    /// Returns messages per second and the 95th percentile of the drift.
    pub fn advance(&mut self, statistics: &Statistics, now: Milliseconds) -> (f64, Milliseconds) {
        let (frames, drift) = (statistics.frames_sent.value(), statistics.drift_counts());
        let seconds = (now - self.started_at).max(1) as f64 / 1_000.0;
        let per_second = frames.saturating_sub(self.frames) as f64 / seconds;
        let recent: Vec<u64> = drift
            .iter()
            .zip(self.drift)
            .map(|(now, before)| now.saturating_sub(before))
            .collect();
        (self.frames, self.drift, self.started_at) = (frames, drift, now);
        (per_second, percentile(&recent))
    }
}

fn percentile(counts: &[u64]) -> Milliseconds {
    let total: u64 = counts.iter().sum();
    let mut seen = 0;
    for (index, count) in counts.iter().enumerate() {
        seen += count;
        if total > 0 && seen * 100 >= total * PERCENT {
            return DRIFT_LIMITS
                .get(index)
                .copied()
                .unwrap_or(DRIFT_LIMITS[DRIFT_LIMITS.len() - 1]);
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_only_counts_what_happened_in_it() {
        let (statistics, mut window) = (Statistics::default(), StatusWindow::default());
        (0..100).for_each(|_| statistics.frames_sent.increase());
        statistics.record_drift(-9_000);
        assert_eq!(window.advance(&statistics, 1_000), (100.0, 10_000));
        (0..96).for_each(|_| statistics.record_drift(80));
        (0..4).for_each(|_| statistics.record_drift(2_000));
        assert_eq!(window.advance(&statistics, 3_000), (0.0, 100));
        assert_eq!(window.advance(&statistics, 5_000), (0.0, 0));
    }
}
