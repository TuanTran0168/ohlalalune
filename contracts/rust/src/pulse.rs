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
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GestureTally {
    pub count: u32,
    pub active_guests: u32,
}
