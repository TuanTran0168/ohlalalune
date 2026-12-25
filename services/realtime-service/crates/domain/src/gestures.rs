//! What guests can do together, and how thousands of small actions become a few
//! numbers for the whole room.

use std::collections::{HashMap, HashSet, VecDeque};

use crate::timeline::SegmentKind;
use crate::{Identifier, Milliseconds};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Aggregation {
    /// How intensely the room does something, from 0 to 1.
    Rate,
    /// Which part of the room is doing something, from 0 to 1.
    Share,
    /// How often it happened since the last pulse.
    Burst,
    /// Shown to the people at the same table, with a name.
    Table,
}

#[derive(Debug, Clone)]
pub struct GestureDefinition {
    pub key: Identifier,
    pub aggregations: Vec<Aggregation>,
    pub limit: RateLimit,
    pub available_in: HashSet<SegmentKind>,
}

impl GestureDefinition {
    pub fn is(&self, aggregation: Aggregation) -> bool {
        self.aggregations.contains(&aggregation)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RateLimit {
    pub count: u32,
    pub per: Milliseconds,
}

/// Lets `count` actions through at once and refills evenly.
#[derive(Debug, Clone)]
pub struct TokenBucket {
    limit: RateLimit,
    /// Tokens times `limit.per`, which keeps the arithmetic exact.
    level: i64,
    updated_at: Milliseconds,
}

impl TokenBucket {
    pub fn new(limit: RateLimit, now: Milliseconds) -> Self {
        Self {
            limit,
            level: Self::capacity(limit),
            updated_at: now,
        }
    }

    pub fn try_take(&mut self, now: Milliseconds) -> bool {
        let elapsed = (now - self.updated_at).max(0);
        self.updated_at = now;
        let refill = elapsed.saturating_mul(i64::from(self.limit.count));
        self.level = self.level.saturating_add(refill).min(Self::capacity(self.limit));
        if self.level < self.limit.per {
            return false;
        }
        self.level -= self.limit.per;
        true
    }

    fn capacity(limit: RateLimit) -> i64 {
        i64::from(limit.count) * limit.per
    }
}

/// What one instance saw of one gesture since its last message.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Tally {
    pub count: u32,
    pub active_guests: u32,
}

/// What the room is told about one gesture. Only the fields the gesture uses
/// are present.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Level {
    pub rate: Option<f64>,
    pub share: Option<f64>,
    pub burst: Option<u32>,
}

impl Level {
    pub fn is_silent(&self) -> bool {
        self.rate.unwrap_or(0.0) == 0.0 && self.share.unwrap_or(0.0) == 0.0 && self.burst.unwrap_or(0) == 0
    }
}

impl Tally {
    pub fn with(self, other: Self) -> Self {
        Self {
            count: self.count.saturating_add(other.count),
            active_guests: self.active_guests.saturating_add(other.active_guests),
        }
    }

    pub fn without(self, part: Self) -> Self {
        Self {
            count: self.count.saturating_sub(part.count),
            active_guests: self.active_guests.saturating_sub(part.active_guests),
        }
    }
}

/// One way to turn tallies from several instances into a number for the room.
/// A new way is a new implementation; rooms and connections stay as they are.
trait AggregationStrategy: Send {
    fn observe(&mut self, instance_id: &Identifier, tally: Tally, now: Milliseconds);
    fn conclude(&mut self, audience: u64, now: Milliseconds, level: &mut Level);
}

/// Levels are rounded to this step, so that invisible changes are not sent.
const LEVEL_STEP: f64 = 0.05;
/// Half of the fastest allowed pace already counts as the whole room joining in.
const FULL_INTENSITY: f64 = 0.5;
const RATE_WINDOW: Milliseconds = 1_000;
const FORGET_INSTANCE_AFTER: Milliseconds = 2_000;
const LARGEST_BURST: u32 = 60;

pub(crate) fn to_step(value: f64) -> f64 {
    let steps = (value.clamp(0.0, 1.0) / LEVEL_STEP).round();
    // Something is happening, so it must not be rounded away.
    let steps = if value > 0.0 { steps.max(1.0) } else { steps };
    (steps * LEVEL_STEP * 100.0).round() / 100.0
}

struct RateStrategy {
    full_pace_per_second: f64,
    window: VecDeque<(Milliseconds, u32)>,
}

impl AggregationStrategy for RateStrategy {
    fn observe(&mut self, _: &Identifier, tally: Tally, now: Milliseconds) {
        if tally.count > 0 {
            self.window.push_back((now, tally.count));
        }
    }

    fn conclude(&mut self, audience: u64, now: Milliseconds, level: &mut Level) {
        while self.window.front().is_some_and(|(at, _)| now - at >= RATE_WINDOW) {
            self.window.pop_front();
        }
        let count: f64 = self.window.iter().map(|(_, count)| f64::from(*count)).sum();
        let per_second = count * 1_000.0 / RATE_WINDOW as f64;
        level.rate = Some(to_step(
            per_second / audience.max(1) as f64 / self.full_pace_per_second,
        ));
    }
}

#[derive(Default)]
struct ShareStrategy {
    active_by_instance: HashMap<Identifier, (Milliseconds, u32)>,
}

impl AggregationStrategy for ShareStrategy {
    fn observe(&mut self, instance_id: &Identifier, tally: Tally, now: Milliseconds) {
        self.active_by_instance
            .insert(instance_id.clone(), (now, tally.active_guests));
    }

    fn conclude(&mut self, audience: u64, now: Milliseconds, level: &mut Level) {
        self.active_by_instance
            .retain(|_, (at, _)| now - *at < FORGET_INSTANCE_AFTER);
        let active: f64 = self
            .active_by_instance
            .values()
            .map(|(_, active)| f64::from(*active))
            .sum();
        level.share = Some(to_step(active / audience.max(1) as f64));
    }
}

#[derive(Default)]
struct BurstStrategy {
    count: u32,
}

impl AggregationStrategy for BurstStrategy {
    fn observe(&mut self, _: &Identifier, tally: Tally, _: Milliseconds) {
        self.count = self.count.saturating_add(tally.count);
    }

    fn conclude(&mut self, _: u64, _: Milliseconds, level: &mut Level) {
        level.burst = Some(std::mem::take(&mut self.count).min(LARGEST_BURST));
    }
}

/// `None` for `Table`, which is delivered directly and never aggregated.
fn strategy_for(aggregation: Aggregation, limit: RateLimit) -> Option<Box<dyn AggregationStrategy>> {
    match aggregation {
        Aggregation::Rate => {
            let fastest = f64::from(limit.count) * 1_000.0 / limit.per as f64;
            Some(Box::new(RateStrategy {
                full_pace_per_second: fastest * FULL_INTENSITY,
                window: VecDeque::new(),
            }))
        }
        Aggregation::Share => Some(Box::<ShareStrategy>::default()),
        Aggregation::Burst => Some(Box::<BurstStrategy>::default()),
        Aggregation::Table => None,
    }
}

/// Combines what every instance reports into the pulse of one room.
pub struct PulseAggregator {
    gestures: Vec<(Identifier, Vec<Box<dyn AggregationStrategy>>)>,
}

impl PulseAggregator {
    pub fn new(catalogue: &[GestureDefinition]) -> Self {
        let gestures = catalogue.iter().map(|gesture| {
            let strategies = gesture
                .aggregations
                .iter()
                .filter_map(|kind| strategy_for(*kind, gesture.limit))
                .collect();
            (gesture.key.clone(), strategies)
        });
        Self {
            gestures: gestures
                .filter(|(_, strategies): &(_, Vec<_>)| !strategies.is_empty())
                .collect(),
        }
    }

    /// Unknown gestures are ignored: a newer instance may already have more.
    pub fn observe(&mut self, instance_id: &Identifier, key: &str, tally: Tally, now: Milliseconds) {
        if let Some((_, strategies)) = self.gestures.iter_mut().find(|(known, _)| &**known == key) {
            for strategy in strategies {
                strategy.observe(instance_id, tally, now);
            }
        }
    }

    /// The gestures that are happening now, in the order of the catalogue.
    pub fn conclude(&mut self, audience: u64, now: Milliseconds) -> Vec<(Identifier, Level)> {
        let levels = self.gestures.iter_mut().map(|(key, strategies)| {
            let mut level = Level::default();
            for strategy in strategies {
                strategy.conclude(audience, now, &mut level);
            }
            (key.clone(), level)
        });
        levels.filter(|(_, level)| !level.is_silent()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gesture(key: &str, aggregation: Aggregation, count: u32, per: Milliseconds) -> GestureDefinition {
        GestureDefinition {
            key: key.into(),
            aggregations: vec![aggregation],
            limit: RateLimit { count, per },
            available_in: HashSet::new(),
        }
    }

    fn aggregator() -> PulseAggregator {
        PulseAggregator::new(&[
            gesture("clap", Aggregation::Rate, 8, 1_000),
            gesture("light", Aggregation::Share, 2, 1_000),
            gesture("flower", Aggregation::Burst, 1, 3_000),
            gesture("clink", Aggregation::Table, 1, 1_000),
        ])
    }

    fn level(levels: &[(Identifier, Level)], key: &str) -> Option<Level> {
        levels
            .iter()
            .find(|(name, _)| &**name == key)
            .map(|(_, level)| *level)
    }

    #[test]
    fn a_small_room_clapping_hard_is_as_loud_as_a_large_one() {
        for people in [10_u32, 5_000] {
            let mut aggregator = aggregator();
            for tick in 0..4 {
                aggregator.observe(
                    &"one".into(),
                    "clap",
                    Tally {
                        count: people,
                        active_guests: 0,
                    },
                    tick * 250,
                );
            }
            assert_eq!(
                level(&aggregator.conclude(u64::from(people), 750), "clap")
                    .unwrap()
                    .rate,
                Some(1.0)
            );
            assert!(
                aggregator.conclude(u64::from(people), 5_000).is_empty(),
                "applause must fade"
            );
        }
    }

    #[test]
    fn shares_add_up_across_instances_and_a_lost_instance_is_forgotten() {
        let mut aggregator = aggregator();
        aggregator.observe(
            &"one".into(),
            "light",
            Tally {
                count: 0,
                active_guests: 30,
            },
            0,
        );
        aggregator.observe(
            &"two".into(),
            "light",
            Tally {
                count: 0,
                active_guests: 10,
            },
            1_000,
        );
        aggregator.observe(
            &"two".into(),
            "light",
            Tally {
                count: 0,
                active_guests: 20,
            },
            1_500,
        );
        assert_eq!(
            level(&aggregator.conclude(100, 1_600), "light").unwrap().share,
            Some(0.5)
        );
        assert_eq!(
            level(&aggregator.conclude(100, 2_000), "light").unwrap().share,
            Some(0.2)
        );
    }

    #[test]
    fn a_burst_is_told_once_and_has_a_ceiling() {
        let mut aggregator = aggregator();
        aggregator.observe(
            &"one".into(),
            "flower",
            Tally {
                count: 500,
                active_guests: 0,
            },
            0,
        );
        assert_eq!(
            level(&aggregator.conclude(1_000, 0), "flower").unwrap().burst,
            Some(LARGEST_BURST)
        );
        assert!(aggregator.conclude(1_000, 250).is_empty());
    }

    #[test]
    fn one_person_clapping_in_a_crowd_is_still_heard() {
        let mut aggregator = aggregator();
        aggregator.observe(
            &"one".into(),
            "clap",
            Tally {
                count: 1,
                active_guests: 0,
            },
            0,
        );
        assert_eq!(
            level(&aggregator.conclude(5_000, 0), "clap").unwrap().rate,
            Some(LEVEL_STEP)
        );
        aggregator.observe(
            &"one".into(),
            "unknown",
            Tally {
                count: 9,
                active_guests: 9,
            },
            0,
        );
        aggregator.observe(
            &"one".into(),
            "clink",
            Tally {
                count: 9,
                active_guests: 9,
            },
            0,
        );
        assert_eq!(aggregator.conclude(5_000, 0).len(), 1);
    }

    #[test]
    fn a_bucket_allows_a_burst_and_then_the_steady_pace() {
        let mut bucket = TokenBucket::new(RateLimit { count: 8, per: 1_000 }, 0);
        let allowed = (0..10_000).filter(|now| bucket.try_take(*now)).count();
        assert!(
            (86..=88).contains(&allowed),
            "{allowed} in ten seconds at eight a second"
        );
        let mut slow = TokenBucket::new(RateLimit { count: 1, per: 3_000 }, 0);
        assert!(slow.try_take(0) && !slow.try_take(2_999) && slow.try_take(3_000));
        assert!(!slow.try_take(-50_000), "a clock that jumps back must not refill");
    }
}
