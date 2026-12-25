use std::collections::{HashMap, VecDeque};
use std::sync::Arc;

use realtime_domain::chat::SlowMode;
use realtime_domain::{Identifier, Milliseconds};

use crate::events::ChatEntry;

/// How many messages a newcomer sees, and how long a quiet channel is kept.
const HISTORY_LENGTH: usize = 50;
pub(crate) const HISTORY_AGE: Milliseconds = 15 * 60 * 1_000;

#[derive(Default)]
struct Channel {
    entries: VecDeque<Arc<ChatEntry>>,
    slow_mode: SlowMode,
}

/// The recent messages of every area and table of one show.
#[derive(Default)]
pub(crate) struct ChatChannels(HashMap<Identifier, Channel>);

impl ChatChannels {
    /// `false` when the message is already known: the journal may repeat itself.
    pub fn add(&mut self, channel_id: &Identifier, entry: Arc<ChatEntry>) -> bool {
        let channel = self.0.entry(channel_id.clone()).or_default();
        if channel
            .entries
            .iter()
            .any(|known| known.message_id == entry.message_id)
        {
            return false;
        }
        // Simulated guests must not make people wait.
        if !entry.is_companion {
            channel.slow_mode.record(entry.sent_at);
        }
        channel.entries.push_back(entry);
        if channel.entries.len() > HISTORY_LENGTH {
            channel.entries.pop_front();
        }
        true
    }

    pub fn recent(&self, channel_id: &str, now: Milliseconds) -> impl Iterator<Item = &Arc<ChatEntry>> {
        let entries = self
            .0
            .get(channel_id)
            .into_iter()
            .flat_map(|channel| &channel.entries);
        entries.filter(move |entry| now - entry.sent_at < HISTORY_AGE)
    }

    pub fn pause(&mut self, channel_id: &str, now: Milliseconds) -> Milliseconds {
        self.0.get_mut(channel_id).map_or_else(
            || SlowMode::default().pause(now),
            |channel| channel.slow_mode.pause(now),
        )
    }

    /// Removes what a muted guest wrote and returns the message identifiers.
    pub fn remove_author(&mut self, guest_id: &str) -> Vec<Identifier> {
        let mut removed = Vec::new();
        for channel in self.0.values_mut() {
            channel.entries.retain(|entry| {
                let is_kept = &*entry.guest_id != guest_id;
                if !is_kept {
                    removed.push(entry.message_id.clone());
                }
                is_kept
            });
        }
        removed
    }

    pub fn forget_quiet(&mut self, now: Milliseconds) {
        self.0.retain(|_, channel| {
            channel
                .entries
                .back()
                .is_some_and(|last| now - last.sent_at < HISTORY_AGE)
        });
    }
}
