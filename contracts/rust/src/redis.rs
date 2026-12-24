//! Key names and values the services share through Redis. The braces are Redis
//! Cluster hash tags: every key of one show lives on one node.

use serde::{Deserialize, Serialize};

use crate::kafka::ChatEntry;

pub const INSTANCES_KEY: &str = "instances:realtime";

pub fn pulse_channel(show_id: &str) -> String {
    format!("pulse:{{{show_id}}}")
}

pub fn presence_key(show_id: &str, area_id: &str) -> String {
    format!("presence:{{{show_id}}}:{area_id}")
}

pub fn area_count_key(show_id: &str) -> String {
    format!("area-count:{{{show_id}}}")
}

pub fn archived_chat_key(chat_message_id: &str) -> String {
    format!("chat:{chat_message_id}")
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchivedChat {
    pub show_id: String,
    pub entry: ChatEntry,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceStatus {
    pub instance_id: String,
    pub connections: u64,
    pub messages_per_second: f64,
    pub drift_p95_milliseconds: u64,
    pub load_level: u8,
    pub reported_at_milliseconds: i64,
}
