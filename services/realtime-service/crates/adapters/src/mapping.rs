//! Translates between the contracts and the domain, so neither has to follow
//! the other when it changes.

use std::collections::BTreeMap;

use ohlalalune_contracts as contracts;
use ohlalalune_contracts::{gestures, kafka, pulse, stage, websocket};
use realtime_application::events::{ChatEntry, ChatScope, ClientCommand, Pulse, TableGesture};
use realtime_application::ports::Contribution;
use realtime_application::ShowState;
use realtime_domain::chat::Rejection;
use realtime_domain::gestures::{Aggregation, GestureDefinition, RateLimit, Tally};
use realtime_domain::playback::{PlaybackReport, PlayerState};
use realtime_domain::room::{Moderation, Seat, Table};
use realtime_domain::timeline::{
    Cue, CueSegment, DayPart, InvalidTimeline, Segment, SegmentKind, ShowMode, ShowStatus, Timeline,
};
use realtime_domain::Identifier;

#[derive(Debug, thiserror::Error)]
pub enum MappingError {
    #[error("unknown segment kind {0}")]
    UnknownSegmentKind(String),
    #[error(transparent)]
    InvalidTimeline(#[from] InvalidTimeline),
    #[error("the show cannot be encoded: {0}")]
    Encoding(#[from] serde_json::Error),
}

fn optional(value: Option<String>) -> Option<Identifier> {
    value.map(Identifier::from)
}

pub fn segment_kind(key: &str) -> Result<SegmentKind, MappingError> {
    SegmentKind::from_key(key).ok_or_else(|| MappingError::UnknownSegmentKind(key.to_owned()))
}

pub fn timeline_to_domain(timeline: &stage::Timeline) -> Result<Timeline, MappingError> {
    let segments = timeline.segments.iter().map(|segment| {
        Ok(Segment {
            id: segment.id.as_str().into(),
            kind: segment_kind(&segment.kind)?,
            offset: segment.offset_milliseconds,
            duration: segment.duration_milliseconds,
            performance_id: optional(segment.performance_id.clone()),
            staging_mode: optional(segment.staging_mode.clone()),
            singer_key: optional(segment.singer_key.clone()),
            costume_key: optional(segment.costume_key.clone()),
            caption: optional(segment.caption.clone()),
            encore_share: segment.encore_share,
        })
    });
    let mapped = Timeline {
        show_id: timeline.show_id.as_str().into(),
        revision: timeline.revision,
        status: match timeline.status {
            stage::ShowStatus::Scheduled => ShowStatus::Scheduled,
            stage::ShowStatus::Finished => ShowStatus::Finished,
            stage::ShowStatus::Cancelled => ShowStatus::Cancelled,
        },
        mode: match timeline.mode {
            stage::ShowMode::Once => ShowMode::Once,
            stage::ShowMode::Loop => ShowMode::Loop,
        },
        scenery_keys: timeline
            .scenery_keys
            .iter()
            .map(|key| key.as_str().into())
            .collect(),
        day_parts: timeline
            .day_parts
            .iter()
            .map(|part| DayPart {
                offset: part.offset_milliseconds,
                theme: part.theme.as_str().into(),
                scenery_key: part.scenery_key.as_str().into(),
            })
            .collect(),
        doors_open_at: timeline.doors_open_at_milliseconds,
        starts_at: timeline.starts_at_milliseconds,
        segments: segments.collect::<Result<_, MappingError>>()?,
    };
    mapped.validate()?;
    Ok(mapped)
}

/// Splits a timeline into what this service computes with and what it only
/// passes on to the browser.
pub fn show_to_domain(timeline: stage::Timeline) -> Result<ShowState, MappingError> {
    let mapped = timeline_to_domain(&timeline)?;
    let content = stage::StageContent {
        show_id: timeline.show_id,
        title: timeline.title,
        mode: timeline.mode,
        scenes: timeline.scenes,
        performances: timeline.performances,
    };
    Ok(ShowState {
        timeline: mapped,
        content: serde_json::to_string(&content)?.into(),
    })
}

pub fn cue_to_contract(cue: &Cue) -> stage::StageCue {
    stage::StageCue {
        order: cue.order,
        scenery_key: cue.scenery_key.to_string(),
        theme: cue.theme.as_ref().map(ToString::to_string),
        current: segment_to_contract(&cue.current),
        next: cue.next.as_ref().map(segment_to_contract),
    }
}

fn segment_to_contract(segment: &CueSegment) -> stage::CueSegment {
    let text = |value: &Option<Identifier>| value.as_ref().map(ToString::to_string);
    stage::CueSegment {
        segment_id: segment.segment_id.to_string(),
        kind: segment.kind.key().to_owned(),
        starts_at_milliseconds: segment.starts_at,
        ends_at_milliseconds: segment.ends_at,
        performance_id: text(&segment.performance_id),
        staging_mode: text(&segment.staging_mode),
        singer_key: text(&segment.singer_key),
        costume_key: text(&segment.costume_key),
        caption: text(&segment.caption),
        encore_share: segment.encore_share,
    }
}

pub fn table_to_domain(table: kafka::TableState) -> Table {
    let seats = table.seats.into_iter().map(|seat| Seat {
        chair_number: seat.chair_number,
        guest_id: seat.guest_id.into(),
        display_name: seat.display_name.into(),
    });
    Table {
        show_id: table.show_id.into(),
        id: table.table_id.into(),
        revision: table.revision,
        number: table.table_number,
        position: table.position.into(),
        area_id: table.area_id.into(),
        seats: seats.collect(),
    }
}

pub fn table_to_view(table: &Table) -> websocket::TableView {
    let seats = table.seats.iter().map(|seat| kafka::Seat {
        chair_number: seat.chair_number,
        guest_id: seat.guest_id.to_string(),
        display_name: seat.display_name.to_string(),
    });
    websocket::TableView {
        table_id: table.id.to_string(),
        table_number: table.number,
        position: table.position.to_string(),
        seats: seats.collect(),
    }
}

pub fn moderation_to_domain(state: kafka::ModerationState) -> Moderation {
    Moderation {
        revision: state.revision,
        muted_until: state.muted_until_milliseconds,
        blocked_guest_ids: state
            .blocked_guest_ids
            .into_iter()
            .map(Identifier::from)
            .collect(),
    }
}

fn scope_to_domain(scope: kafka::ChatScope) -> ChatScope {
    match scope {
        kafka::ChatScope::Area => ChatScope::Area,
        kafka::ChatScope::Table => ChatScope::Table,
    }
}

pub fn chat_to_domain(entry: kafka::ChatEntry) -> ChatEntry {
    ChatEntry {
        message_id: entry.chat_message_id.into(),
        scope: scope_to_domain(entry.scope),
        guest_id: entry.guest_id.into(),
        display_name: entry.display_name.into(),
        text: entry.text.into(),
        sent_at: entry.sent_at_milliseconds,
        is_companion: entry.is_companion,
    }
}

pub fn chat_to_contract(entry: &ChatEntry) -> kafka::ChatEntry {
    kafka::ChatEntry {
        chat_message_id: entry.message_id.to_string(),
        scope: match entry.scope {
            ChatScope::Area => kafka::ChatScope::Area,
            ChatScope::Table => kafka::ChatScope::Table,
        },
        guest_id: entry.guest_id.to_string(),
        display_name: entry.display_name.to_string(),
        text: entry.text.to_string(),
        sent_at_milliseconds: entry.sent_at,
        is_companion: entry.is_companion,
    }
}

pub fn pulse_to_contract(pulse: &Pulse) -> websocket::RoomPulse {
    let levels = pulse.levels.iter().map(|(key, level)| {
        let level = websocket::GestureLevel {
            rate: level.rate,
            share: level.share,
            burst: level.burst,
        };
        (key.to_string(), level)
    });
    websocket::RoomPulse {
        audience_count: pulse.audience_count,
        companion_count: Some(pulse.companion_count).filter(|count| *count > 0),
        gestures: levels.collect(),
    }
}

fn tallies_to_contract(tallies: &[(Identifier, Tally)]) -> BTreeMap<String, pulse::GestureTally> {
    let convert = |(key, tally): &(Identifier, Tally)| {
        let tally = pulse::GestureTally {
            count: tally.count,
            active_guests: tally.active_guests,
        };
        (key.to_string(), tally)
    };
    tallies.iter().map(convert).collect()
}

fn tallies_to_domain(tallies: BTreeMap<String, pulse::GestureTally>) -> Vec<(Identifier, Tally)> {
    let convert = |(key, tally): (String, pulse::GestureTally)| {
        let tally = Tally {
            count: tally.count,
            active_guests: tally.active_guests,
        };
        (key.into(), tally)
    };
    tallies.into_iter().map(convert).collect()
}

pub fn contribution_to_contract(contribution: &Contribution) -> pulse::PulseContribution {
    let table_gestures = contribution
        .table_gestures
        .iter()
        .map(|gesture| pulse::TableGesture {
            table_id: gesture.table_id.to_string(),
            key: gesture.key.to_string(),
            guest_id: gesture.guest_id.to_string(),
            display_name: gesture.display_name.to_string(),
        });
    pulse::PulseContribution {
        schema_version: contracts::envelope::SCHEMA_VERSION,
        instance_id: contribution.instance_id.to_string(),
        show_id: contribution.show_id.to_string(),
        sent_at_milliseconds: contribution.sent_at,
        gestures: tallies_to_contract(&contribution.tallies),
        companion_gestures: tallies_to_contract(&contribution.companion_tallies),
        table_gestures: table_gestures.collect(),
    }
}

pub fn contribution_to_domain(contribution: pulse::PulseContribution) -> Contribution {
    let table_gestures = contribution
        .table_gestures
        .into_iter()
        .map(|gesture| TableGesture {
            table_id: gesture.table_id.into(),
            key: gesture.key.into(),
            guest_id: gesture.guest_id.into(),
            display_name: gesture.display_name.into(),
        });
    Contribution {
        instance_id: contribution.instance_id.into(),
        show_id: contribution.show_id.into(),
        sent_at: contribution.sent_at_milliseconds,
        tallies: tallies_to_domain(contribution.gestures),
        companion_tallies: tallies_to_domain(contribution.companion_gestures),
        table_gestures: table_gestures.collect(),
    }
}

/// `None` for `authenticate`, which is only valid as the first message.
pub fn command_to_domain(message: websocket::ClientMessage) -> Option<ClientCommand> {
    Some(match message {
        websocket::ClientMessage::Authenticate { .. } => return None,
        websocket::ClientMessage::ClockPing {
            client_sent_at_milliseconds,
        } => ClientCommand::ClockPing {
            client_sent_at: client_sent_at_milliseconds,
        },
        websocket::ClientMessage::Gesture { key, is_active } => ClientCommand::Gesture {
            key: key.into(),
            is_active,
        },
        websocket::ClientMessage::ChatMessage {
            client_message_id,
            scope,
            text,
        } => ClientCommand::Chat {
            client_message_id: client_message_id.into(),
            scope: scope_to_domain(scope),
            text,
        },
        websocket::ClientMessage::PlaybackReport(report) => ClientCommand::Playback(PlaybackReport {
            segment_id: report.segment_id.into(),
            position: report.position_milliseconds,
            measured_at: report.measured_at_milliseconds,
            player_state: match report.player_state {
                websocket::PlayerState::Playing => PlayerState::Playing,
                websocket::PlayerState::Buffering => PlayerState::Buffering,
                websocket::PlayerState::Paused => PlayerState::Paused,
                websocket::PlayerState::Failed => PlayerState::Failed,
            },
            is_following_show: report.is_following_show,
        }),
    })
}

pub fn rejection_to_contract(rejection: Rejection) -> websocket::ChatRejection {
    use websocket::ChatRejection as Contract;
    match rejection {
        Rejection::TooFast => Contract::TooFast,
        Rejection::NotAllowed => Contract::NotAllowed,
        Rejection::Muted => Contract::Muted,
        Rejection::ContainsLink => Contract::ContainsLink,
        Rejection::BlockedWord => Contract::BlockedWord,
        Rejection::Repeated => Contract::Repeated,
        Rejection::InvalidText => Contract::InvalidText,
        Rejection::NoTable => Contract::NoTable,
        Rejection::Unavailable => Contract::Unavailable,
    }
}

/// The gestures of `contracts/gestures.json`.
pub fn gesture_catalogue() -> Result<Vec<GestureDefinition>, MappingError> {
    let catalogue = gestures::catalogue()?;
    let definitions = catalogue.into_iter().map(|gesture| {
        let aggregations = gesture.aggregations.iter().map(|aggregation| match aggregation {
            gestures::Aggregation::Rate => Aggregation::Rate,
            gestures::Aggregation::Share => Aggregation::Share,
            gestures::Aggregation::Burst => Aggregation::Burst,
            gestures::Aggregation::Table => Aggregation::Table,
        });
        Ok(GestureDefinition {
            key: gesture.key.into(),
            aggregations: aggregations.collect(),
            limit: RateLimit {
                count: gesture.limit.count,
                per: gesture.limit.per_milliseconds.into(),
            },
            available_in: gesture
                .available_in
                .iter()
                .map(|kind| segment_kind(kind))
                .collect::<Result<_, _>>()?,
        })
    });
    definitions.collect()
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use serde_json::Value;

    use super::*;

    fn fixture(name: &str) -> Value {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join(format!("../../../../contracts/fixtures/{name}.json"));
        serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap()
    }

    /// The Director runs the same cases against its own implementation.
    #[test]
    fn cues_equal_the_shared_timeline_cases() {
        // The whole folder, so a new case cannot be forgotten here.
        let folder =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../../contracts/fixtures/timeline");
        let files: Vec<_> = std::fs::read_dir(folder)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .collect();
        assert!(files.len() >= 6);
        for path in files {
            let name = path.file_stem().unwrap().to_str().unwrap();
            let document = fixture(&format!("timeline/{name}"));
            let timeline =
                timeline_to_domain(&serde_json::from_value(document["timeline"].clone()).unwrap()).unwrap();
            for case in document["cases"].as_array().unwrap() {
                let now = case["nowMilliseconds"].as_i64().unwrap();
                let expected: stage::StageCue = serde_json::from_value(case["expected"].clone()).unwrap();
                assert_eq!(
                    cue_to_contract(&timeline.resolve(now)),
                    expected,
                    "{name} at {now}"
                );
            }
        }
    }

    #[test]
    fn a_broken_timeline_is_refused() {
        let original: stage::Timeline =
            serde_json::from_value(fixture("timeline/once")["timeline"].clone()).unwrap();
        type Change = fn(&mut stage::Timeline);
        let changes: [Change; 4] = [
            |timeline| timeline.segments.clear(),
            |timeline| timeline.scenery_keys.clear(),
            |timeline| timeline.segments[1].offset_milliseconds += 1,
            |timeline| timeline.segments[0].kind = "encore".into(),
        ];
        assert!(timeline_to_domain(&original).is_ok());
        for change in changes {
            let mut broken = original.clone();
            change(&mut broken);
            assert!(timeline_to_domain(&broken).is_err());
        }
    }

    #[test]
    fn a_contribution_survives_the_journey() {
        for name in ["pulse-contribution", "pulse-contribution-companions"] {
            let contribution: pulse::PulseContribution =
                serde_json::from_value(fixture(&format!("pulse/{name}.v1"))).unwrap();
            assert_eq!(
                contribution_to_contract(&contribution_to_domain(contribution.clone())),
                contribution
            );
        }
        assert!(gesture_catalogue().unwrap().len() >= 7);
    }
}
