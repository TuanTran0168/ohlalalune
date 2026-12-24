use bytes::Bytes;
use ohlalalune_contracts::websocket::{InstructionAction, ServerBody, ServerMessage, Welcome};
use realtime_application::events::{Frame, ServerEvent, ShowContent};
use realtime_application::ports::Encoder;
use realtime_domain::Milliseconds;
use serde_json::value::{to_raw_value, RawValue};

use crate::mapping::{
    chat_to_contract, cue_to_contract, error_to_contract, pulse_to_contract, rejection_to_contract,
    table_to_view,
};

type Body = ServerBody<Box<RawValue>>;

pub struct JsonEncoder;

impl Encoder for JsonEncoder {
    fn encode(&self, event: &ServerEvent, now: Milliseconds) -> Frame {
        let message = to_body(event).map(|body| ServerMessage {
            body,
            server_time_milliseconds: now,
        });
        match message.and_then(|message| serde_json::to_vec(&message)) {
            Ok(encoded) => encoded.into(),
            Err(error) => {
                // Only possible when a number is not finite; the browser skips an empty frame.
                tracing::error!(%error, "a message could not be encoded");
                Bytes::new()
            }
        }
    }
}

fn length(milliseconds: Milliseconds) -> u64 {
    u64::try_from(milliseconds).unwrap_or(0)
}

/// The show is already JSON, so it is copied and not decoded.
fn raw(content: &ShowContent) -> Result<Box<RawValue>, serde_json::Error> {
    RawValue::from_string(content.to_string()).or_else(|_| to_raw_value(&()))
}

fn to_body(event: &ServerEvent) -> Result<Body, serde_json::Error> {
    Ok(match event {
        ServerEvent::Welcome(welcome) => ServerBody::Welcome(Box::new(Welcome {
            guest_id: welcome.guest_id.to_string(),
            display_name: welcome.display_name.to_string(),
            area_id: welcome.area_id.to_string(),
            cue: cue_to_contract(&welcome.cue),
            content: raw(&welcome.content)?,
            table: welcome.table.as_deref().map(table_to_view),
            pulse: pulse_to_contract(&welcome.pulse),
            recent_chat: welcome
                .recent_chat
                .iter()
                .map(|entry| chat_to_contract(entry))
                .collect(),
            can_chat: welcome.can_chat,
            report_interval_milliseconds: length(welcome.report_interval),
        })),
        ServerEvent::ClockPong {
            client_sent_at,
            server_received_at,
        } => ServerBody::ClockPong {
            client_sent_at_milliseconds: *client_sent_at,
            server_received_at_milliseconds: *server_received_at,
        },
        ServerEvent::StageCue(cue) => ServerBody::StageCue(Box::new(cue_to_contract(cue))),
        ServerEvent::StageContent(content) => ServerBody::StageContent(Box::new(raw(content)?)),
        ServerEvent::Seek(instruction) => ServerBody::PlaybackInstruction {
            action: InstructionAction::Seek,
            segment_id: instruction.segment_id.to_string(),
            position_milliseconds: instruction.position,
            at_server_time_milliseconds: instruction.at_server_time,
        },
        ServerEvent::Table(table) => ServerBody::Table {
            table: table.as_deref().map(table_to_view),
        },
        ServerEvent::Pulse(pulse) => ServerBody::RoomPulse(pulse_to_contract(pulse)),
        ServerEvent::TableGesture(gesture) => ServerBody::TableGesture {
            key: gesture.key.to_string(),
            guest_id: gesture.guest_id.to_string(),
            display_name: gesture.display_name.to_string(),
        },
        ServerEvent::Chat(entry) => ServerBody::ChatMessage(chat_to_contract(entry)),
        ServerEvent::ChatRejected {
            client_message_id,
            reason,
        } => ServerBody::ChatRejected {
            client_message_id: client_message_id.to_string(),
            reason: rejection_to_contract(*reason),
        },
        ServerEvent::ChatRemoved(message_ids) => ServerBody::ChatRemoved {
            chat_message_ids: message_ids.iter().map(ToString::to_string).collect(),
        },
        ServerEvent::Tuning { report_interval } => ServerBody::ClientTuning {
            report_interval_milliseconds: length(*report_interval),
        },
        ServerEvent::ReconnectSoon { after } => ServerBody::ReconnectSoon {
            after_milliseconds: length(*after),
        },
        ServerEvent::Error(kind) => ServerBody::Error {
            code: error_to_contract(*kind),
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn content_is_passed_on_untouched() {
        let content: ShowContent =
            r#"{"showId":"s","title":"Đêm trăng","scenes":{},"addedLater":[1,2]}"#.into();
        let frame = JsonEncoder.encode(&ServerEvent::StageContent(content.clone()), 42);
        let expected = format!(r#"{{"type":"stage_content","data":{content},"serverTimeMilliseconds":42}}"#);
        assert_eq!(std::str::from_utf8(&frame).unwrap(), expected);
    }
}
