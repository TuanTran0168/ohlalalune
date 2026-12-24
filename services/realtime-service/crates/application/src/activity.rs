//! What a guest did lately. It belongs to the guest and not to a connection:
//! coming back, or opening a second tab, gives nobody a fresh allowance.

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use dashmap::DashMap;
use realtime_domain::gestures::{GestureDefinition, TokenBucket};
use realtime_domain::{Identifier, Milliseconds};

use crate::room::lock;

const REMEMBERED_TEXTS: usize = 5;
/// Longer than any limit looks back.
const REMEMBERED_FOR: Milliseconds = 10 * 60 * 1_000;

pub(crate) struct Activity {
    buckets: Vec<TokenBucket>,
    /// How many connections have each gesture switched on.
    active: Vec<u32>,
    last_chat_at: Option<Milliseconds>,
    previous_texts: VecDeque<String>,
    last_seen_at: Milliseconds,
}

impl Activity {
    fn new(catalogue: &[GestureDefinition], now: Milliseconds) -> Self {
        Self {
            buckets: catalogue
                .iter()
                .map(|gesture| TokenBucket::new(gesture.limit, now))
                .collect(),
            active: vec![0; catalogue.len()],
            last_chat_at: None,
            previous_texts: VecDeque::new(),
            last_seen_at: now,
        }
    }

    pub fn may_gesture(&mut self, index: usize, now: Milliseconds) -> bool {
        self.buckets[index].try_take(now)
    }

    /// Whether the guest was not doing it on any other connection.
    pub fn switch_on(&mut self, index: usize) -> bool {
        self.active[index] += 1;
        self.active[index] == 1
    }

    /// Whether no other connection of the guest is still doing it.
    pub fn switch_off(&mut self, index: usize) -> bool {
        self.active[index] -= 1;
        self.active[index] == 0
    }

    pub fn has_paused(&self, pause: Milliseconds, now: Milliseconds) -> bool {
        self.last_chat_at.is_none_or(|last| now - last >= pause)
    }

    pub fn previous_texts(&self) -> &VecDeque<String> {
        &self.previous_texts
    }

    pub fn remember_text(&mut self, text: String, now: Milliseconds) {
        self.last_chat_at = Some(now);
        self.previous_texts.push_back(text);
        if self.previous_texts.len() > REMEMBERED_TEXTS {
            self.previous_texts.pop_front();
        }
    }

    pub fn leave(&mut self, now: Milliseconds) {
        self.last_seen_at = now;
    }
}

#[derive(Default)]
pub(crate) struct Activities(DashMap<Identifier, Arc<Mutex<Activity>>>);

impl Activities {
    pub fn of(
        &self,
        guest_id: &Identifier,
        catalogue: &[GestureDefinition],
        now: Milliseconds,
    ) -> Arc<Mutex<Activity>> {
        let create = || Arc::new(Mutex::new(Activity::new(catalogue, now)));
        self.0.entry(guest_id.clone()).or_insert_with(create).clone()
    }

    /// Forgets guests who left a while ago. The map is locked while it looks, so
    /// nobody can come back unnoticed in between.
    pub fn forget_absent(&self, now: Milliseconds) {
        self.0.retain(|_, activity| {
            Arc::strong_count(activity) > 1 || now - lock(activity).last_seen_at < REMEMBERED_FOR
        });
    }
}
