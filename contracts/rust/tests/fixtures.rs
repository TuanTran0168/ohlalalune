use std::fs;
use std::path::PathBuf;

use ohlalalune_contracts::envelope::{decode, DecodeError, Message};
use ohlalalune_contracts::gestures::catalogue;
use ohlalalune_contracts::kafka::{AttendanceRecorded, ChatPosted, ModerationState, RoomMoment, TableState};
use ohlalalune_contracts::pulse::PulseContribution;
use ohlalalune_contracts::stage::{StageCue, Timeline};
use ohlalalune_contracts::websocket::{ClientMessage, ServerMessage};
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;

fn fixture(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../fixtures")
        .join(format!("{name}.json"));
    serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap()
}

/// Compares as numbers, because `0` and `0.0` are the same JSON number but not
/// the same `serde_json::Value`.
fn same(left: &Value, right: &Value) -> bool {
    match (left, right) {
        (Value::Number(left), Value::Number(right)) => left.as_f64() == right.as_f64(),
        (Value::Array(left), Value::Array(right)) => {
            left.len() == right.len() && left.iter().zip(right).all(|(left, right)| same(left, right))
        }
        (Value::Object(left), Value::Object(right)) => {
            left.len() == right.len()
                && left
                    .iter()
                    .all(|(key, value)| right.get(key).is_some_and(|other| same(value, other)))
        }
        _ => left == right,
    }
}

fn assert_round_trip<Typed: DeserializeOwned + Serialize>(before: &Value) {
    let typed: Typed = serde_json::from_value(before.clone()).unwrap();
    let after = serde_json::to_value(&typed).unwrap();
    assert!(same(before, &after), "changed\nbefore: {before}\nafter:  {after}");
}

#[test]
fn kafka_fixtures_round_trip() {
    assert_round_trip::<Message<Timeline>>(&fixture("kafka/show-timeline.v1"));
    assert_round_trip::<Message<TableState>>(&fixture("kafka/table-state.v1"));
    assert_round_trip::<Message<ModerationState>>(&fixture("kafka/moderation-state.v1"));
    assert_round_trip::<Message<ChatPosted>>(&fixture("kafka/chat-message.v1"));
    assert_round_trip::<Message<ChatPosted>>(&fixture("kafka/chat-message-companion.v1"));
    assert_round_trip::<Message<AttendanceRecorded>>(&fixture("kafka/attendance-recorded.v1"));
    assert_round_trip::<Message<RoomMoment>>(&fixture("kafka/room-moment.v1"));
    assert_round_trip::<Message<RoomMoment>>(&fixture("kafka/room-moment-quiet.v1"));
}

#[test]
fn websocket_and_pulse_fixtures_round_trip() {
    for message in fixture("websocket/client-messages.v1").as_array().unwrap() {
        assert_round_trip::<ClientMessage>(message);
    }
    for name in ["server-messages", "server-messages-companions"] {
        for message in fixture(&format!("websocket/{name}.v1")).as_array().unwrap() {
            assert_round_trip::<ServerMessage>(message);
        }
    }
    assert_round_trip::<PulseContribution>(&fixture("pulse/pulse-contribution-companions.v1"));
    assert_round_trip::<PulseContribution>(&fixture("pulse/pulse-contribution.v1"));
}

#[test]
fn timeline_cases_round_trip() {
    for name in [
        "timeline/once",
        "timeline/cancelled",
        "timeline/loop",
        "timeline/encore",
        "timeline/guest-song",
    ] {
        let document = fixture(name);
        assert_round_trip::<Timeline>(&document["timeline"]);
        for case in document["cases"].as_array().unwrap() {
            assert_round_trip::<StageCue>(&case["expected"]);
        }
    }
}

#[test]
fn decoding_is_tolerant_but_not_blind() {
    let with_new_field = br#"{"messageId":"m","schemaVersion":1,"occurredAtMilliseconds":1,"addedLater":true,
        "data":{"guestId":"g","revision":1,"mutedUntilMilliseconds":0,"blockedGuestIds":[],"alsoNew":1}}"#;
    assert!(decode::<ModerationState>(with_new_field).is_ok());
    let future =
        br#"{"messageId":"m","schemaVersion":2,"occurredAtMilliseconds":1,"data":{"shape":"unknown"}}"#;
    assert!(matches!(
        decode::<ModerationState>(future),
        Err(DecodeError::UnsupportedVersion(2))
    ));
    assert!(matches!(
        decode::<ModerationState>(b"{"),
        Err(DecodeError::Malformed(_))
    ));
}

#[test]
fn the_gesture_catalogue_is_usable() {
    let gestures = catalogue().unwrap();
    assert!(gestures
        .iter()
        .all(|gesture| gesture.limit.count > 0 && !gesture.aggregations.is_empty()));
}

#[test]
fn token_and_redis_values_round_trip() {
    for name in ["token/admission-claims.v1", "token/admission-claims-companion.v1"] {
        assert_round_trip::<ohlalalune_contracts::token::AdmissionClaims>(&fixture(name));
    }
    assert_round_trip::<ohlalalune_contracts::redis::ArchivedChat>(&fixture("redis/archived-chat.v1"));
    assert_round_trip::<ohlalalune_contracts::redis::InstanceStatus>(&fixture("redis/instance-status.v1"));
}

#[test]
fn redis_keys_match_the_other_languages() {
    use ohlalalune_contracts::redis::*;
    let keys = fixture("redis/keys");
    let text = |name: &str| keys[name].as_str().unwrap();
    assert_eq!(pulse_channel(text("showId")), text("pulseChannel"));
    assert_eq!(presence_key(text("showId"), text("areaId")), text("presence"));
    assert_eq!(area_count_key(text("showId")), text("areaCount"));
    assert_eq!(archived_chat_key(text("chatMessageId")), text("archivedChat"));
    assert_eq!(INSTANCES_KEY, text("instances"));
}
