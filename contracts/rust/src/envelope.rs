use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

pub const SCHEMA_VERSION: u32 = 1;

/// The envelope around everything that travels through Kafka.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message<Data> {
    pub message_id: String,
    pub schema_version: u32,
    pub occurred_at_milliseconds: i64,
    pub data: Data,
}

#[derive(Debug, thiserror::Error)]
pub enum DecodeError {
    #[error("message does not match its contract: {0}")]
    Malformed(#[from] serde_json::Error),
    #[error("unsupported schema version {0}")]
    UnsupportedVersion(u32),
}

/// Tolerates unknown fields, so an older reader survives a newer writer, and
/// refuses a message it cannot be expected to understand.
pub fn decode<Data: DeserializeOwned>(body: &[u8]) -> Result<Message<Data>, DecodeError> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Version {
        schema_version: u32,
    }
    let version: Version = serde_json::from_slice(body)?;
    if version.schema_version != SCHEMA_VERSION {
        return Err(DecodeError::UnsupportedVersion(version.schema_version));
    }
    Ok(serde_json::from_slice(body)?)
}
