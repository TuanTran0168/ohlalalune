use serde::{Deserialize, Serialize};

pub const ADMISSION_AUDIENCE: &str = "ohlalalune-realtime";

/// The payload of the EdDSA token that opens a WebSocket.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdmissionClaims {
    pub aud: String,
    /// The guest.
    pub sub: String,
    pub iat: u64,
    pub exp: u64,
    pub show_id: String,
    pub display_name: String,
    pub area_id: String,
    pub can_chat: bool,
    /// A simulated guest.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub is_companion: bool,
}
