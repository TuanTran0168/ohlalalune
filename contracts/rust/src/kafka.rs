use serde::{Deserialize, Serialize};

use crate::websocket::RoomPulse;

pub const TOPIC_SHOW_TIMELINE: &str = "ohlalalune.show.timeline.v1";
pub const TOPIC_TABLE_STATE: &str = "ohlalalune.table.state.v1";
pub const TOPIC_MODERATION_STATE: &str = "ohlalalune.moderation.state.v1";
pub const TOPIC_CHAT_MESSAGE: &str = "ohlalalune.chat.message.v1";
pub const TOPIC_ATTENDANCE_RECORDED: &str = "ohlalalune.attendance.recorded.v1";
pub const TOPIC_ROOM_MOMENT: &str = "ohlalalune.room.moment.v1";

/// The largest batch `attendance-recorded.v1` allows.
pub const MAXIMUM_ATTENDANCE_GUESTS: usize = 500;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TableState {
    pub show_id: String,
    pub table_id: String,
    pub revision: i64,
    pub table_number: u32,
    pub position: String,
    pub area_id: String,
    pub seats: Vec<Seat>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Seat {
    pub chair_number: u32,
    pub guest_id: String,
    pub display_name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModerationState {
    pub guest_id: String,
    pub revision: i64,
    pub muted_until_milliseconds: i64,
    pub blocked_guest_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPosted {
    pub show_id: String,
    pub channel_id: String,
    pub entry: ChatEntry,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ChatScope {
    Area,
    Table,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatEntry {
    pub chat_message_id: String,
    pub scope: ChatScope,
    pub guest_id: String,
    pub display_name: String,
    pub text: String,
    pub sent_at_milliseconds: i64,
    /// A simulated guest.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub is_companion: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttendanceRecorded {
    pub show_id: String,
    pub segment_id: String,
    pub performance_id: String,
    pub guest_ids: Vec<String>,
}

/// What the whole room did during a few seconds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomMoment {
    pub show_id: String,
    pub at_milliseconds: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub performance_id: Option<String>,
    pub pulse: RoomPulse,
}
