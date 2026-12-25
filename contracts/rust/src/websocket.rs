use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::kafka::{ChatEntry, ChatScope, Seat};
use crate::stage::{StageContent, StageCue};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    content = "data",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum ClientMessage {
    Authenticate {
        admission_token: String,
    },
    ClockPing {
        client_sent_at_milliseconds: f64,
    },
    Gesture {
        key: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        is_active: Option<bool>,
    },
    ChatMessage {
        client_message_id: String,
        scope: ChatScope,
        text: String,
    },
    PlaybackReport(PlaybackReport),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackReport {
    pub segment_id: String,
    pub position_milliseconds: i64,
    pub measured_at_milliseconds: i64,
    pub player_state: PlayerState,
    pub is_following_show: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlayerState {
    Playing,
    Buffering,
    Paused,
    Failed,
}

/// `Content` is `StageContent` for whoever reads it. The service that only
/// passes it on uses already encoded JSON instead.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerMessage<Content = StageContent> {
    #[serde(flatten)]
    pub body: ServerBody<Content>,
    pub server_time_milliseconds: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    content = "data",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum ServerBody<Content = StageContent> {
    Welcome(Box<Welcome<Content>>),
    ClockPong {
        client_sent_at_milliseconds: f64,
        server_received_at_milliseconds: i64,
    },
    StageCue(Box<StageCue>),
    StageContent(Box<Content>),
    PlaybackInstruction {
        action: InstructionAction,
        segment_id: String,
        position_milliseconds: i64,
        at_server_time_milliseconds: i64,
    },
    Table {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        table: Option<TableView>,
    },
    RoomPulse(RoomPulse),
    TableGesture {
        key: String,
        guest_id: String,
        display_name: String,
    },
    ChatMessage(ChatEntry),
    ChatRejected {
        client_message_id: String,
        reason: ChatRejection,
    },
    ChatRemoved {
        chat_message_ids: Vec<String>,
    },
    ClientTuning {
        report_interval_milliseconds: u64,
    },
    ReconnectSoon {
        after_milliseconds: u64,
    },
    Error {
        code: ErrorCode,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Welcome<Content = StageContent> {
    pub guest_id: String,
    pub display_name: String,
    pub area_id: String,
    pub cue: StageCue,
    pub content: Content,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub table: Option<TableView>,
    pub pulse: RoomPulse,
    pub recent_chat: Vec<ChatEntry>,
    pub can_chat: bool,
    pub report_interval_milliseconds: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InstructionAction {
    Seek,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TableView {
    pub table_id: String,
    pub table_number: u32,
    pub position: String,
    pub seats: Vec<Seat>,
}

/// `audience_count` is absent when presence is unavailable: the room never
/// shows an invented number.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomPulse {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub audience_count: Option<u64>,
    /// How many of the audience are simulated. Never zero.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub companion_count: Option<u64>,
    pub gestures: BTreeMap<String, GestureLevel>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct GestureLevel {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rate: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub share: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub burst: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ChatRejection {
    TooFast,
    NotAllowed,
    Muted,
    ContainsLink,
    BlockedWord,
    Repeated,
    InvalidText,
    NoTable,
    Unavailable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    InvalidMessage,
    Unauthenticated,
    ShowNotFound,
    TooManyConnections,
    MessageTooLarge,
}
