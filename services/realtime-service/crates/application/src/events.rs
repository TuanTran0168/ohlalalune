use std::sync::Arc;

use bytes::Bytes;
use realtime_domain::chat::Rejection;
use realtime_domain::gestures::Level;
use realtime_domain::playback::{PlaybackReport, SeekInstruction};
use realtime_domain::room::Table;
use realtime_domain::timeline::Cue;
use realtime_domain::{Identifier, Milliseconds};

/// An encoded message. Cloning one shares the memory, so sending the same frame
/// to a thousand guests does not copy it a thousand times.
pub type Frame = Bytes;

/// What the browser needs to draw a show. This service only passes it on, so it
/// stays encoded from Kafka to the browser.
pub type ShowContent = Arc<str>;

#[derive(Debug, Clone, PartialEq)]
pub enum ClientCommand {
    ClockPing {
        client_sent_at: f64,
    },
    Gesture {
        key: Identifier,
        is_active: Option<bool>,
    },
    Chat {
        client_message_id: Identifier,
        scope: ChatScope,
        text: String,
    },
    Playback(PlaybackReport),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChatScope {
    Area,
    Table,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ChatEntry {
    pub message_id: Identifier,
    pub scope: ChatScope,
    pub guest_id: Identifier,
    pub display_name: Identifier,
    pub text: Arc<str>,
    pub sent_at: Milliseconds,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TableGesture {
    pub table_id: Identifier,
    pub key: Identifier,
    pub guest_id: Identifier,
    pub display_name: Identifier,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Pulse {
    /// Absent when nobody can tell. The room never shows an invented number.
    pub audience_count: Option<u64>,
    pub levels: Vec<(Identifier, Level)>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorKind {
    InvalidMessage,
    Unauthenticated,
    ShowNotFound,
    TooManyConnections,
    MessageTooLarge,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Welcome {
    pub guest_id: Identifier,
    pub display_name: Identifier,
    pub area_id: Identifier,
    pub cue: Cue,
    pub content: ShowContent,
    pub table: Option<Arc<Table>>,
    pub pulse: Pulse,
    pub recent_chat: Vec<Arc<ChatEntry>>,
    pub can_chat: bool,
    pub report_interval: Milliseconds,
}

#[derive(Debug, Clone, PartialEq)]
pub enum ServerEvent {
    Welcome(Box<Welcome>),
    ClockPong {
        client_sent_at: f64,
        server_received_at: Milliseconds,
    },
    StageCue(Cue),
    StageContent(ShowContent),
    Seek(SeekInstruction),
    Table(Option<Arc<Table>>),
    Pulse(Pulse),
    TableGesture(TableGesture),
    Chat(Arc<ChatEntry>),
    ChatRejected {
        client_message_id: Identifier,
        reason: Rejection,
    },
    ChatRemoved(Vec<Identifier>),
    Tuning {
        report_interval: Milliseconds,
    },
    ReconnectSoon {
        after: Milliseconds,
    },
    Error(ErrorKind),
}
