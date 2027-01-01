//! Most rooms are on one instance only. Telling the others about such a room is
//! work for Redis that nobody hears.

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use tokio::time::Instant;

/// Whoever opens a room says so at once. This is for the case that it was lost.
const ASK_AGAIN_AFTER: Duration = Duration::from_secs(30);
/// This instance listens to its own rooms too.
const ONLY_THIS_INSTANCE: u64 = 1;

/// Which channels somebody else listens to as well. A channel is known only
/// while this instance listens to it; about any other nothing can be concluded.
#[derive(Default)]
pub struct Neighbours(Mutex<HashMap<String, Room>>);

struct Room {
    heard_at: Instant,
    alone_until: Option<Instant>,
}

impl Neighbours {
    fn rooms(&self) -> MutexGuard<'_, HashMap<String, Room>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn listen(&self, channel: &str, now: Instant) {
        let room = Room {
            heard_at: now,
            alone_until: None,
        };
        self.rooms().insert(channel.to_owned(), room);
    }

    pub fn leave(&self, channel: &str) {
        self.rooms().remove(channel);
    }

    /// Without a connection of its own, the one who still listens may be another.
    pub fn leave_all(&self) {
        self.rooms().clear();
    }

    pub fn hear(&self, channel: &str, now: Instant) {
        if let Some(room) = self.rooms().get_mut(channel) {
            (room.heard_at, room.alone_until) = (now, None);
        }
    }

    /// Redis answers each message with how many received it. A Redis Cluster
    /// counts only those at one of its nodes, so there this must not be used.
    pub fn learn(&self, channel: &str, received_by: u64, asked_at: Instant) {
        if let Some(room) = self.rooms().get_mut(channel) {
            let is_alone = received_by <= ONLY_THIS_INSTANCE && room.heard_at <= asked_at;
            room.alone_until = is_alone.then(|| asked_at + ASK_AGAIN_AFTER);
        }
    }

    pub fn is_alone(&self, channel: &str, now: Instant) -> bool {
        let rooms = self.rooms();
        let alone_until = rooms.get(channel).and_then(|room| room.alone_until);
        alone_until.is_some_and(|until| now < until)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROOM: &str = "pulse:{s1}";
    const MOMENT: Duration = Duration::from_millis(1);

    #[test]
    fn a_room_nobody_else_has_is_quiet_for_a_while() {
        let (neighbours, now) = (Neighbours::default(), Instant::now());
        neighbours.listen(ROOM, now);
        assert!(!neighbours.is_alone(ROOM, now), "nobody was asked yet");
        neighbours.learn(ROOM, 1, now);
        assert!(neighbours.is_alone(ROOM, now + ASK_AGAIN_AFTER - MOMENT));
        assert!(!neighbours.is_alone(ROOM, now + ASK_AGAIN_AFTER));
        neighbours.learn(ROOM, 2, now);
        assert!(!neighbours.is_alone(ROOM, now));
    }

    #[test]
    fn whoever_opens_the_room_is_noticed_at_once() {
        let (neighbours, now) = (Neighbours::default(), Instant::now());
        neighbours.listen(ROOM, now);
        neighbours.learn(ROOM, 1, now);
        neighbours.hear(ROOM, now + MOMENT);
        assert!(!neighbours.is_alone(ROOM, now + MOMENT));
        // This answer was on its way before the other one came.
        neighbours.learn(ROOM, 1, now);
        assert!(!neighbours.is_alone(ROOM, now + MOMENT));
    }

    #[test]
    fn nothing_is_concluded_about_a_room_this_instance_does_not_hear() {
        let (neighbours, now) = (Neighbours::default(), Instant::now());
        neighbours.listen(ROOM, now);
        neighbours.leave_all();
        neighbours.learn(ROOM, 1, now);
        assert!(!neighbours.is_alone(ROOM, now));
    }
}
