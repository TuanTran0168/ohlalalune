//! What an instance gives up first when it is too busy. Cues are never on the
//! list: applause may be late, the show may not.

use crate::Milliseconds;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Default)]
pub enum LoadLevel {
    #[default]
    Normal = 0,
    /// The room pulse is sent half as often.
    SlowerPulse = 1,
    /// Browsers also report their position less often.
    FewerReports = 2,
    /// New guests are sent to another instance.
    Full = 3,
}

impl LoadLevel {
    pub const fn pulse_interval(self) -> Milliseconds {
        match self {
            Self::Normal => 250,
            Self::SlowerPulse | Self::FewerReports | Self::Full => 500,
        }
    }

    pub const fn report_interval(self) -> Milliseconds {
        match self {
            Self::Normal | Self::SlowerPulse => 5_000,
            Self::FewerReports | Self::Full => 15_000,
        }
    }
}

const LATE: Milliseconds = 100;
const ON_TIME: Milliseconds = 40;
const ESCALATE_AFTER: Milliseconds = 5_000;
const RELAX_AFTER: Milliseconds = 15_000;
const FULL_FROM_PERCENT: u64 = 95;

/// Reacts to lateness within one evaluation, but relaxes slowly, so that the
/// level does not flicker around the limit.
#[derive(Debug, Default)]
pub struct LoadPolicy {
    level: LoadLevel,
    late_since: Option<Milliseconds>,
    calm_since: Option<Milliseconds>,
}

impl LoadPolicy {
    pub fn evaluate(
        &mut self,
        worst_lateness: Milliseconds,
        connections: u64,
        maximum_connections: u64,
        now: Milliseconds,
    ) -> LoadLevel {
        if worst_lateness > LATE {
            self.calm_since = None;
            let since = *self.late_since.get_or_insert(now);
            self.level = match self.level {
                LoadLevel::Normal => LoadLevel::SlowerPulse,
                LoadLevel::SlowerPulse if now - since >= ESCALATE_AFTER => LoadLevel::FewerReports,
                unchanged => unchanged,
            };
        } else if worst_lateness <= ON_TIME {
            self.late_since = None;
            let since = *self.calm_since.get_or_insert(now);
            if now - since >= RELAX_AFTER {
                self.calm_since = Some(now);
                self.level = match self.level {
                    LoadLevel::FewerReports | LoadLevel::Full => LoadLevel::SlowerPulse,
                    LoadLevel::SlowerPulse | LoadLevel::Normal => LoadLevel::Normal,
                };
            }
        }
        let is_full = connections * 100 >= maximum_connections * FULL_FROM_PERCENT;
        if is_full {
            LoadLevel::Full
        } else {
            self.level
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escalates_step_by_step_and_relaxes_slowly() {
        let mut policy = LoadPolicy::default();
        let mut levels = Vec::new();
        for second in 0..45 {
            let lateness = if second < 10 { 250 } else { 5 };
            let level = policy.evaluate(lateness, 0, 1_000, second * 1_000);
            if levels.last() != Some(&level) {
                levels.push(level);
            }
        }
        assert_eq!(
            levels,
            [
                LoadLevel::SlowerPulse,
                LoadLevel::FewerReports,
                LoadLevel::SlowerPulse,
                LoadLevel::Normal
            ]
        );
    }

    #[test]
    fn a_full_instance_recovers_as_soon_as_guests_leave() {
        let mut policy = LoadPolicy::default();
        assert_eq!(policy.evaluate(0, 950, 1_000, 0), LoadLevel::Full);
        assert_eq!(policy.evaluate(0, 949, 1_000, 1_000), LoadLevel::Normal);
    }
}
