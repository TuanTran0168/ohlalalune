use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ShowStatus {
    Scheduled,
    Finished,
    Cancelled,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ShowMode {
    Once,
    Loop,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Timeline {
    pub show_id: String,
    pub revision: i64,
    pub title: String,
    pub status: ShowStatus,
    pub mode: ShowMode,
    pub scenery_keys: Vec<String>,
    pub scenes: BTreeMap<String, Scene>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub day_parts: Vec<DayPart>,
    pub doors_open_at_milliseconds: i64,
    pub starts_at_milliseconds: i64,
    pub total_duration_milliseconds: i64,
    pub segments: Vec<Segment>,
    pub performances: BTreeMap<String, Performance>,
}

/// A stretch of a round that lasts one day. The last one that began decides the
/// theme and the scenery, instead of `scenery_keys`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DayPart {
    pub offset_milliseconds: i64,
    pub theme: String,
    pub scenery_key: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Segment {
    pub id: String,
    pub kind: String,
    pub offset_milliseconds: i64,
    pub duration_milliseconds: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub performance_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub staging_mode: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub singer_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub costume_key: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub is_request_slot: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub encore_share: Option<f64>,
    /// Names the wish of a guest for which a music room plays this.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Performance {
    pub title: String,
    pub artist: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub singer_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub costume_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub genre_key: Option<String>,
    pub source: Source,
    pub beats_per_minute: u32,
    pub fallback_staging_mode: String,
    pub lighting: Vec<LightingCue>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum Source {
    Youtube {
        video_id: String,
        start_milliseconds: i64,
    },
    LicensedAudio {
        url: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        voice_track_url: Option<String>,
    },
    LicensedVideo {
        url: String,
    },
    Synthesized {
        arrangement_key: String,
    },
    /// A track that plays in the player of the place it comes from.
    Embedded {
        provider: String,
        track_id: String,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LightingCue {
    pub at_milliseconds: i64,
    pub colors: [String; 2],
    pub intensity: f64,
    pub pulse_milliseconds: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Scene {
    pub weather: Weather,
    pub moon: Moon,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub band_key: Option<String>,
    pub costume_key: String,
    pub flower_key: String,
    pub ambience_key: String,
    pub accent_color: String,
    pub crowd_seed: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Weather {
    pub kind: String,
    pub intensity: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Moon {
    pub phase: f64,
    pub altitude: f64,
}

/// What a browser follows. `order` is `[revision, loop, segment]`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StageCue {
    pub order: [i64; 3],
    pub scenery_key: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub theme: Option<String>,
    pub current: CueSegment,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next: Option<CueSegment>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CueSegment {
    pub segment_id: String,
    pub kind: String,
    pub starts_at_milliseconds: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ends_at_milliseconds: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub singer_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub costume_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub performance_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub staging_mode: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub encore_share: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StageContent {
    pub show_id: String,
    pub title: String,
    pub mode: ShowMode,
    pub scenes: BTreeMap<String, Scene>,
    pub performances: BTreeMap<String, Performance>,
}
