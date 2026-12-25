use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// What one realtime instance tells the others about its own guests.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PulseContribution {
    pub schema_version: u32,
    pub instance_id: String,
    pub show_id: String,
    pub sent_at_milliseconds: i64,
    pub gestures: BTreeMap<String, GestureTally>,
    /// The part of `gestures` that simulated guests did.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub companion_gestures: BTreeMap<String, GestureTally>,
    /// People at one table may be connected to different instances.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub table_gestures: Vec<TableGesture>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TableGesture {
    pub table_id: String,
    pub key: String,
    pub guest_id: String,
    pub display_name: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GestureTally {
    pub count: u32,
    pub active_guests: u32,
}
