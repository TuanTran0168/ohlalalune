use std::collections::HashMap;

use crate::{Identifier, Milliseconds};

/// Adds up how long each guest was in the room during one song.
#[derive(Debug, Default)]
pub struct AttendanceTracker {
    heard: HashMap<Identifier, Milliseconds>,
}

impl AttendanceTracker {
    /// Records one stay. A guest may leave and come back several times.
    pub fn add_stay(
        &mut self,
        guest_id: &Identifier,
        joined_at: Milliseconds,
        left_at: Milliseconds,
        song_started_at: Milliseconds,
    ) {
        let heard = left_at - joined_at.max(song_started_at);
        if heard > 0 {
            *self.heard.entry(guest_id.clone()).or_default() += heard;
        }
    }

    /// The guests who heard at least half of the song, and a clean start.
    pub fn conclude(&mut self, song_duration: Milliseconds) -> Vec<Identifier> {
        let heard = std::mem::take(&mut self.heard);
        heard
            .into_iter()
            .filter(|(_, heard)| heard * 2 >= song_duration)
            .map(|(guest_id, _)| guest_id)
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn half_a_song_is_enough_and_stays_add_up() {
        let mut tracker = AttendanceTracker::default();
        tracker.add_stay(&"whole".into(), 0, 1_100, 1_000);
        tracker.add_stay(&"short".into(), 1_000, 1_049, 1_000);
        tracker.add_stay(&"twice".into(), 1_000, 1_030, 1_000);
        tracker.add_stay(&"twice".into(), 1_080, 1_100, 1_000);
        tracker.add_stay(&"before".into(), 0, 900, 1_000);
        let mut guests = tracker.conclude(100);
        guests.sort();
        assert_eq!(guests, ["twice".into(), "whole".into()] as [Identifier; 2]);
        assert!(tracker.conclude(0).is_empty());
    }
}
