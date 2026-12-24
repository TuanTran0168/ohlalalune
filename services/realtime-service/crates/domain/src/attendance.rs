use std::collections::HashMap;

use crate::{Identifier, Milliseconds};

/// Adds up how long each guest was in the room during one song.
#[derive(Debug, Default)]
pub struct AttendanceTracker {
    song_started_at: Option<Milliseconds>,
    heard: HashMap<Identifier, Milliseconds>,
}

impl AttendanceTracker {
    /// A tracker that never hears of a song counts nothing.
    pub fn new(song_started_at: Option<Milliseconds>) -> Self {
        Self {
            song_started_at,
            heard: HashMap::new(),
        }
    }

    /// Records one stay. A guest may leave and come back several times.
    pub fn add_stay(&mut self, guest_id: &Identifier, joined_at: Milliseconds, left_at: Milliseconds) {
        let Some(song_started_at) = self.song_started_at else {
            return;
        };
        let heard = left_at - joined_at.max(song_started_at);
        if heard > 0 {
            *self.heard.entry(guest_id.clone()).or_default() += heard;
        }
    }

    /// Ends the song and starts counting for the next one, if one follows.
    /// Returns the guests who heard at least half of the song that ended.
    pub fn switch_song(
        &mut self,
        next_started_at: Option<Milliseconds>,
        now: Milliseconds,
    ) -> Vec<Identifier> {
        let heard = std::mem::take(&mut self.heard);
        let Some(started_at) = std::mem::replace(&mut self.song_started_at, next_started_at) else {
            return Vec::new();
        };
        heard
            .into_iter()
            .filter(|(_, heard)| heard * 2 >= now - started_at)
            .map(|(guest_id, _)| guest_id)
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn half_a_song_is_enough_and_stays_add_up() {
        let mut tracker = AttendanceTracker::new(Some(1_000));
        tracker.add_stay(&"whole".into(), 0, 1_100);
        tracker.add_stay(&"short".into(), 1_000, 1_049);
        tracker.add_stay(&"twice".into(), 1_000, 1_030);
        tracker.add_stay(&"twice".into(), 1_080, 1_100);
        tracker.add_stay(&"before".into(), 0, 900);
        let mut guests = tracker.switch_song(Some(1_100), 1_100);
        guests.sort();
        assert_eq!(guests, ["twice".into(), "whole".into()] as [Identifier; 2]);
        assert!(tracker.switch_song(None, 1_200).is_empty());
    }

    #[test]
    fn nothing_is_counted_between_songs() {
        let mut tracker = AttendanceTracker::default();
        tracker.add_stay(&"early".into(), 0, 1_000);
        assert!(tracker.heard.is_empty());
        assert!(tracker.switch_song(Some(1_000), 1_000).is_empty());
    }
}
