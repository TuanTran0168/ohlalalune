//! What the room felt like, kept in steps of a few seconds. The Director decides
//! by them, and guests who were here can relive them later.

use crate::gestures::{to_step, Level};
use crate::{Identifier, Milliseconds};

/// Long enough to be few, short enough for applause to stay where it was.
const MOMENT_LENGTH: Milliseconds = 2_000;

/// Even when nobody moves, somebody listens: these moments are always kept.
/// Whoever counts the audience relies on them being this far apart.
const QUIET_MOMENT_EVERY: Milliseconds = 10_000;

#[derive(Debug, Clone, PartialEq)]
pub struct Moment {
    /// A whole multiple of the length, so that every instance names it alike.
    pub at: Milliseconds,
    pub levels: Vec<(Identifier, Level)>,
}

/// Turns the pulses of one room into moments.
#[derive(Default)]
pub struct MomentKeeper {
    at: Milliseconds,
    pulse_count: u32,
    levels: Vec<(Identifier, Level)>,
}

impl MomentKeeper {
    /// Returns a moment when the first pulse after it arrives. Of the silent ones
    /// only a few are worth keeping.
    pub fn observe(&mut self, levels: &[(Identifier, Level)], now: Milliseconds) -> Option<Moment> {
        let at = now - now.rem_euclid(MOMENT_LENGTH);
        let finished = if at == self.at { None } else { self.conclude() };
        self.at = at;
        self.pulse_count += 1;
        for (key, level) in levels {
            let index = self
                .levels
                .iter()
                .position(|(known, _)| known == key)
                .unwrap_or_else(|| {
                    self.levels.push((key.clone(), Level::default()));
                    self.levels.len() - 1
                });
            add(&mut self.levels[index].1, *level);
        }
        finished
    }

    fn conclude(&mut self) -> Option<Moment> {
        let pulses = f64::from(std::mem::take(&mut self.pulse_count));
        if pulses == 0.0 {
            return None;
        }
        let mut levels = std::mem::take(&mut self.levels);
        for (_, level) in &mut levels {
            level.rate = level.rate.map(|sum| to_step(sum / pulses));
        }
        let is_worth_keeping = !levels.is_empty() || self.at % QUIET_MOMENT_EVERY == 0;
        is_worth_keeping.then_some(Moment { at: self.at, levels })
    }
}

/// Rates are summed here and divided at the end. The largest share counts,
/// because everybody saw it.
fn add(kept: &mut Level, new: Level) {
    let combine = |kept: Option<f64>, new: Option<f64>, how: fn(f64, f64) -> f64| match (kept, new) {
        (Some(kept), Some(new)) => Some(how(kept, new)),
        (kept, new) => kept.or(new),
    };
    kept.rate = combine(kept.rate, new.rate, |sum, rate| sum + rate);
    kept.share = combine(kept.share, new.share, f64::max);
    if let Some(burst) = new.burst {
        kept.burst = Some(kept.burst.unwrap_or(0).saturating_add(burst));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn level(rate: Option<f64>, share: Option<f64>, burst: Option<u32>) -> Level {
        Level { rate, share, burst }
    }

    #[test]
    fn a_moment_sums_up_its_pulses() {
        let mut keeper = MomentKeeper::default();
        let loud = [
            ("clap".into(), level(Some(1.0), None, None)),
            ("encore".into(), level(None, Some(0.55), None)),
            ("flower".into(), level(None, None, Some(2))),
        ];
        let quieter = [
            ("encore".into(), level(None, Some(0.3), None)),
            ("flower".into(), level(None, None, Some(1))),
        ];
        assert_eq!(keeper.observe(&loud, 10_100), None);
        assert_eq!(keeper.observe(&quieter, 11_900), None);
        let moment = keeper.observe(&[], 12_000).unwrap();
        assert_eq!(moment.at, 10_000);
        assert_eq!(
            moment.levels,
            [
                ("clap".into(), level(Some(0.5), None, None)),
                ("encore".into(), level(None, Some(0.55), None)),
                ("flower".into(), level(None, None, Some(3))),
            ]
        );
    }

    #[test]
    fn of_a_silent_room_one_moment_in_five_is_kept() {
        let mut keeper = MomentKeeper::default();
        let kept: Vec<_> = (13..=100)
            .filter_map(|tick| keeper.observe(&[], tick * 250))
            .map(|moment| moment.at)
            .collect();
        assert_eq!(kept, [10_000, 20_000]);
    }
}
