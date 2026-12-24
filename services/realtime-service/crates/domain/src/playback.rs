use crate::{Identifier, Milliseconds};

#[derive(Debug, Clone, Copy)]
pub struct CorrectionPolicy {
    /// How far a guest may be from the show before being moved.
    pub tolerance: Milliseconds,
    /// A player needs time to settle after a seek.
    pub pause_after_correction: Milliseconds,
    /// A device that cannot keep up is left in peace after this many attempts.
    pub corrections_per_song: u32,
}

impl Default for CorrectionPolicy {
    fn default() -> Self {
        Self {
            tolerance: 1_500,
            pause_after_correction: 10_000,
            corrections_per_song: 3,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlayerState {
    Playing,
    Buffering,
    Paused,
    Failed,
}

#[derive(Debug, Clone, PartialEq)]
pub struct PlaybackReport {
    pub segment_id: Identifier,
    pub position: Milliseconds,
    /// When the position was read, in server time.
    pub measured_at: Milliseconds,
    pub player_state: PlayerState,
    pub is_following_show: bool,
}

/// The song a guest should be hearing.
#[derive(Debug, Clone, PartialEq)]
pub struct CurrentSong {
    pub segment_id: Identifier,
    pub starts_at: Milliseconds,
    pub ends_at: Milliseconds,
}

/// "Be at `position` at the moment `at_server_time`": network delay cannot make
/// this wrong, because the browser adds the time that passed since.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeekInstruction {
    pub segment_id: Identifier,
    pub position: Milliseconds,
    pub at_server_time: Milliseconds,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Assessment {
    /// Positive when the guest is ahead; `None` when the report says nothing.
    pub drift: Option<Milliseconds>,
    pub instruction: Option<SeekInstruction>,
}

/// A reported time further away than this comes from a broken clock.
const LONGEST_PLAUSIBLE_DELAY: Milliseconds = 10_000;
/// Close to the end a seek would only be heard as a stutter.
const NO_CORRECTION_BEFORE_END: Milliseconds = 5_000;

/// Keeps one guest in time with the show.
#[derive(Debug, Default)]
pub struct PlaybackCorrector {
    policy: CorrectionPolicy,
    segment_id: Option<Identifier>,
    corrections: u32,
    corrected_at: Option<Milliseconds>,
}

impl PlaybackCorrector {
    pub fn new(policy: CorrectionPolicy) -> Self {
        Self {
            policy,
            ..Self::default()
        }
    }

    pub fn assess(
        &mut self,
        report: &PlaybackReport,
        song: Option<&CurrentSong>,
        now: Milliseconds,
    ) -> Assessment {
        const NOTHING: Assessment = Assessment {
            drift: None,
            instruction: None,
        };
        let Some(song) = song.filter(|song| song.segment_id == report.segment_id) else {
            return NOTHING; // the report crossed the change of song on its way
        };
        if report.player_state != PlayerState::Playing
            || (now - report.measured_at).abs() > LONGEST_PLAUSIBLE_DELAY
        {
            return NOTHING;
        }
        if self.segment_id.as_ref() != Some(&song.segment_id) {
            (self.segment_id, self.corrections, self.corrected_at) = (Some(song.segment_id.clone()), 0, None);
        }
        let drift = report.position - (report.measured_at - song.starts_at);
        let is_settling = self
            .corrected_at
            .is_some_and(|at| report.measured_at - at < self.policy.pause_after_correction);
        let may_correct = report.is_following_show
            && drift.abs() > self.policy.tolerance
            && !is_settling
            && self.corrections < self.policy.corrections_per_song
            && song.ends_at - now > NO_CORRECTION_BEFORE_END;
        if !may_correct {
            return Assessment {
                drift: Some(drift),
                instruction: None,
            };
        }
        self.corrections += 1;
        self.corrected_at = Some(now);
        let instruction = SeekInstruction {
            segment_id: song.segment_id.clone(),
            position: now - song.starts_at,
            at_server_time: now,
        };
        Assessment {
            drift: Some(drift),
            instruction: Some(instruction),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const START: Milliseconds = 1_000_000;

    fn song(id: &str) -> CurrentSong {
        CurrentSong {
            segment_id: id.into(),
            starts_at: START,
            ends_at: START + 240_000,
        }
    }

    fn report(position: Milliseconds, measured_at: Milliseconds) -> PlaybackReport {
        PlaybackReport {
            segment_id: "s1".into(),
            position,
            measured_at,
            player_state: PlayerState::Playing,
            is_following_show: true,
        }
    }

    fn drift_of(corrector: &mut PlaybackCorrector, after: Milliseconds, drift: Milliseconds) -> Assessment {
        let now = START + after;
        corrector.assess(&report(after + drift, now), Some(&song("s1")), now)
    }

    #[test]
    fn small_drift_is_left_alone_and_large_drift_is_corrected() {
        let mut corrector = PlaybackCorrector::default();
        assert_eq!(drift_of(&mut corrector, 20_000, 1_500).instruction, None);
        let assessment = drift_of(&mut corrector, 25_000, -1_501);
        assert_eq!(assessment.drift, Some(-1_501));
        let instruction = assessment.instruction.unwrap();
        assert_eq!(
            (instruction.position, instruction.at_server_time),
            (25_000, START + 25_000)
        );
    }

    #[test]
    fn waits_between_corrections_and_gives_up_after_three() {
        let mut corrector = PlaybackCorrector::default();
        let corrected: Vec<_> = (0..12)
            .map(|step| step * 5_000)
            .filter(|after| {
                drift_of(&mut corrector, 20_000 + after, 8_000)
                    .instruction
                    .is_some()
            })
            .collect();
        assert_eq!(corrected, [0, 10_000, 20_000]);
    }

    #[test]
    fn a_new_song_starts_counting_again() {
        let mut corrector = PlaybackCorrector::new(CorrectionPolicy {
            corrections_per_song: 1,
            ..Default::default()
        });
        assert!(drift_of(&mut corrector, 10_000, 9_000).instruction.is_some());
        assert!(drift_of(&mut corrector, 30_000, 9_000).instruction.is_none());
        let next = PlaybackReport {
            segment_id: "s2".into(),
            ..report(60_000, START + 40_000)
        };
        assert!(corrector
            .assess(&next, Some(&song("s2")), START + 40_000)
            .instruction
            .is_some());
    }

    #[test]
    fn never_disturbs_a_guest_who_should_be_left_alone() {
        let now = START + 60_000;
        let far_off = report(0, now);
        let cases = [
            (
                "buffering",
                PlaybackReport {
                    player_state: PlayerState::Buffering,
                    ..far_off.clone()
                },
                now,
            ),
            (
                "paused",
                PlaybackReport {
                    player_state: PlayerState::Paused,
                    ..far_off.clone()
                },
                now,
            ),
            (
                "not following",
                PlaybackReport {
                    is_following_show: false,
                    ..far_off.clone()
                },
                now,
            ),
            (
                "another song",
                PlaybackReport {
                    segment_id: "s0".into(),
                    ..far_off.clone()
                },
                now,
            ),
            (
                "broken clock",
                PlaybackReport {
                    measured_at: 0,
                    ..far_off.clone()
                },
                now,
            ),
            ("song is ending", report(0, START + 236_000), START + 236_000),
        ];
        for (name, report, now) in cases {
            let assessment = PlaybackCorrector::default().assess(&report, Some(&song("s1")), now);
            assert_eq!(assessment.instruction, None, "{name}");
        }
        assert_eq!(
            PlaybackCorrector::default().assess(&far_off, None, now).drift,
            None
        );
    }
}
