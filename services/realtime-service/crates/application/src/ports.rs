//! What the application needs from the outside. Methods without `async` must
//! return at once: they are called on the path of every guest.

use std::sync::Arc;

use async_trait::async_trait;
use realtime_domain::gestures::Tally;
use realtime_domain::{Identifier, Milliseconds};
use tokio::sync::mpsc;

use crate::events::{ChatEntry, Frame, Pulse, ServerEvent, TableGesture};
use crate::statistics::InstanceStatus;

pub trait Clock: Send + Sync {
    fn now(&self) -> Milliseconds;
}

pub trait IdentifierGenerator: Send + Sync {
    fn new_id(&self) -> Identifier;
}

pub trait Encoder: Send + Sync {
    fn encode(&self, event: &ServerEvent, now: Milliseconds) -> Frame;
}

/// What one instance tells the others about its own guests in one show.
#[derive(Debug, Clone, PartialEq)]
pub struct Contribution {
    pub instance_id: Identifier,
    pub show_id: Identifier,
    pub sent_at: Milliseconds,
    pub tallies: Vec<(Identifier, Tally)>,
    /// The part of `tallies` that simulated guests did.
    pub companion_tallies: Vec<(Identifier, Tally)>,
    pub table_gestures: Vec<TableGesture>,
}

/// How instances learn about each other's guests. Today everybody tells
/// everybody; a show served by very many instances can use an aggregator behind
/// the same port. Losing a message is harmless.
pub trait PulseTopology: Send + Sync {
    fn publish(&self, contribution: Contribution);
    /// Contributions of the other instances, until the receiver is dropped.
    fn join(&self, show_id: &Identifier) -> mpsc::Receiver<Arc<Contribution>>;
}

#[derive(Debug, thiserror::Error)]
#[error("presence is unavailable")]
pub struct PresenceUnavailable;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Attendee {
    pub area_id: Identifier,
    pub guest_id: Identifier,
    pub is_companion: bool,
}

/// Everybody in the room, and how many of them are simulated.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Audience {
    pub total: u64,
    pub companions: u64,
}

impl Audience {
    pub fn people(self) -> u64 {
        self.total.saturating_sub(self.companions)
    }
}

#[async_trait]
pub trait Presence: Send + Sync {
    /// Marks guests as online until `expires_at`, and forgets those who left before `now`.
    async fn refresh(
        &self,
        show_id: &Identifier,
        guests: Vec<Attendee>,
        now: Milliseconds,
        expires_at: Milliseconds,
    ) -> Result<(), PresenceUnavailable>;
    async fn count(&self, show_id: &Identifier, now: Milliseconds) -> Result<Audience, PresenceUnavailable>;
}

#[derive(Debug, thiserror::Error)]
#[error("the journal cannot take more messages now")]
pub struct JournalUnavailable;

/// The durable log. Chat comes back from it, which gives every instance the
/// same messages in the same order.
pub trait Journal: Send + Sync {
    fn record_chat(
        &self,
        show_id: &Identifier,
        channel_id: &Identifier,
        entry: &ChatEntry,
    ) -> Result<(), JournalUnavailable>;
    fn record_attendance(
        &self,
        show_id: &Identifier,
        segment_id: &Identifier,
        performance_id: &Identifier,
        guest_ids: &[Identifier],
    ) -> Result<(), JournalUnavailable>;
    /// Every instance in the room says the same, so one message is enough and
    /// the others may be ignored.
    fn record_moment(
        &self,
        show_id: &Identifier,
        at: Milliseconds,
        performance_id: Option<&Identifier>,
        pulse: &Pulse,
    ) -> Result<(), JournalUnavailable>;
}

/// Keeps a copy of each message for a while, in case somebody reports it.
pub trait ChatArchive: Send + Sync {
    fn keep(&self, show_id: &Identifier, entry: &ChatEntry);
}

#[async_trait]
pub trait InstanceReporter: Send + Sync {
    async fn report(&self, status: InstanceStatus);
}

/// What a signed admission says about a guest.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Admission {
    pub show_id: Identifier,
    pub guest_id: Identifier,
    pub display_name: Identifier,
    pub area_id: Identifier,
    pub can_chat: bool,
    /// A simulated guest. Only the Director can say so, because it signs the admission.
    pub is_companion: bool,
}
