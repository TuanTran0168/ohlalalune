//! Who gets to see what other guests say and do.

use std::sync::Arc;

use realtime_domain::room::Moderation;
use realtime_domain::{Identifier, Milliseconds};

use crate::chat::HISTORY_AGE;
use crate::events::{ChatEntry, ChatScope, ServerEvent, TableGesture};
use crate::lounge::Lounge;
use crate::room::{lock, Room};

impl Lounge {
    pub fn apply_moderation(&self, guest_id: &Identifier, moderation: Option<Moderation>) {
        let Some(moderation) = moderation else {
            self.moderation.remove(guest_id);
            return;
        };
        if self
            .moderation
            .get(guest_id)
            .is_some_and(|known| known.revision >= moderation.revision)
        {
            return;
        }
        let now = self.services.clock.now();
        let is_muted = moderation.is_muted(now);
        self.moderation.insert(guest_id.clone(), Arc::new(moderation));
        if is_muted {
            self.remove_messages_of(guest_id, now);
        }
    }

    fn remove_messages_of(&self, guest_id: &Identifier, now: Milliseconds) {
        let shows: Vec<_> = self
            .shows
            .iter()
            .map(|show| (show.key().clone(), show.value().clone()))
            .collect();
        for (show_id, show) in shows {
            let removed = lock(&show.chat).remove_author(guest_id);
            if let Some(room) = self.room(&show_id).filter(|_| !removed.is_empty()) {
                let frame = self
                    .services
                    .encoder
                    .encode(&ServerEvent::ChatRemoved(removed), now);
                room.all_members()
                    .iter()
                    .for_each(|member| member.deliver(&frame));
            }
        }
    }

    /// Older messages are of no use to this instance.
    pub fn wants_chat_since(&self) -> Milliseconds {
        self.services.clock.now() - HISTORY_AGE
    }

    /// Delivers a message that came back from the journal.
    pub fn apply_chat(&self, show_id: &Identifier, channel_id: &Identifier, entry: ChatEntry) {
        let now = self.services.clock.now();
        if entry.sent_at < self.wants_chat_since() || self.is_muted(&entry.guest_id, now) {
            return;
        }
        let show = self.show(show_id);
        let entry = Arc::new(entry);
        if !lock(&show.chat).add(channel_id, entry.clone()) {
            return;
        }
        let Some(room) = self.room(show_id) else { return };
        let members = match entry.scope {
            ChatScope::Area => room.members_in_area(channel_id),
            ChatScope::Table => {
                let table = lock(&show.seating).table(channel_id);
                let seats = table.iter().flat_map(|table| &table.seats);
                seats.flat_map(|seat| room.members_of(&seat.guest_id)).collect()
            }
        };
        let author = entry.guest_id.clone();
        let frame = self.services.encoder.encode(&ServerEvent::Chat(entry), now);
        for member in members {
            if !self.has_blocked(&member.guest_id, &author) {
                member.offer(&frame);
            }
        }
    }

    pub(crate) fn is_muted(&self, guest_id: &str, now: Milliseconds) -> bool {
        self.moderation
            .get(guest_id)
            .is_some_and(|moderation| moderation.is_muted(now))
    }

    pub(crate) fn has_blocked(&self, guest_id: &str, other_id: &str) -> bool {
        self.moderation
            .get(guest_id)
            .is_some_and(|moderation| moderation.blocked_guest_ids.contains(other_id))
    }

    /// Shows a gesture to the other people at the table.
    pub(crate) fn show_table_gesture(&self, room: &Room, gesture: &TableGesture) {
        let Some(show) = self.shows.get(&room.show_id).map(|show| show.value().clone()) else {
            return;
        };
        let Some(table) = lock(&show.seating).table(&gesture.table_id) else {
            return;
        };
        let frame = self.services.encoder.encode(
            &ServerEvent::TableGesture(gesture.clone()),
            self.services.clock.now(),
        );
        for seat in table
            .seats
            .iter()
            .filter(|seat| seat.guest_id != gesture.guest_id)
        {
            for member in room.members_of(&seat.guest_id) {
                if !self.has_blocked(&member.guest_id, &gesture.guest_id) {
                    member.offer(&frame);
                }
            }
        }
    }
}
