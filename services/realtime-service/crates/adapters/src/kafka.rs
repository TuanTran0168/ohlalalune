//! State comes in and facts go out through Kafka.
//!
//! Every instance reads every partition itself, without a consumer group: each
//! one needs the whole state, and after a restart it simply reads it again.

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};
use std::sync::Arc;
use std::time::Duration;

use ohlalalune_contracts::envelope::{decode, DecodeError, Message, SCHEMA_VERSION};
use ohlalalune_contracts::kafka::{
    AttendanceRecorded, ChatPosted, ModerationState, RoomMoment, TableState, TOPIC_ATTENDANCE_RECORDED,
    TOPIC_CHAT_MESSAGE, TOPIC_MODERATION_STATE, TOPIC_ROOM_MOMENT, TOPIC_SHOW_TIMELINE, TOPIC_TABLE_STATE,
};
use ohlalalune_contracts::stage::Timeline;
use ohlalalune_shared::retry::Backoff;
use rdkafka::client::ClientContext;
use rdkafka::config::ClientConfig;
use rdkafka::consumer::{Consumer, ConsumerContext, StreamConsumer};
use rdkafka::error::{KafkaError, KafkaResult};
use rdkafka::message::{BorrowedMessage, DeliveryResult};
use rdkafka::producer::{BaseRecord, Producer, ProducerContext, ThreadedProducer};
use rdkafka::{Message as _, Offset, TopicPartitionList};
use realtime_application::events::{ChatEntry, Pulse};
use realtime_application::ports::{Clock, IdentifierGenerator, Journal, JournalUnavailable};
use realtime_application::Lounge;
use realtime_domain::{Identifier, Milliseconds};
use serde_json::Value;
use tokio::sync::watch;

use crate::mapping::{
    chat_to_contract, chat_to_domain, moderation_to_domain, pulse_to_contract, show_to_domain,
    table_to_domain, MappingError,
};

const TOPICS: [&str; 4] = [
    TOPIC_SHOW_TIMELINE,
    TOPIC_TABLE_STATE,
    TOPIC_MODERATION_STATE,
    TOPIC_CHAT_MESSAGE,
];
const CLIENT_TIMEOUT: Duration = Duration::from_secs(10);
const RECONNECT: Backoff = Backoff {
    first: Duration::from_millis(500),
    longest: Duration::from_secs(10),
};

#[derive(Debug, thiserror::Error)]
enum ReadError {
    #[error(transparent)]
    Kafka(#[from] KafkaError),
    #[error("topic {0} does not exist yet")]
    MissingTopic(&'static str),
    #[error("the task was stopped")]
    Stopped,
}

#[derive(Debug, thiserror::Error)]
enum MessageError {
    #[error(transparent)]
    Decode(#[from] DecodeError),
    #[error(transparent)]
    Mapping(#[from] MappingError),
    #[error("the key {0:?} is not known")]
    Key(String),
}

/// Reaching the end of a partition is news here, not a problem to log.
struct ReaderContext;

impl ClientContext for ReaderContext {
    fn error(&self, error: KafkaError, reason: &str) {
        if !matches!(
            error,
            KafkaError::Global(rdkafka::types::RDKafkaErrorCode::PartitionEOF)
        ) {
            tracing::warn!(%error, reason, "Kafka reported a problem");
        }
    }
}

impl ConsumerContext for ReaderContext {}

type Reader = StreamConsumer<ReaderContext>;

/// The next message to read, by partition.
type Positions = HashMap<i32, i64>;

/// Keeps the application up to date with everything the Director decides.
///
/// Every topic has a client of its own: the library announces the end of a
/// partition by its number only, which would be ambiguous between topics.
pub struct StateReader {
    brokers: String,
    lounge: Arc<Lounge>,
    unfinished: watch::Sender<HashSet<&'static str>>,
}

impl StateReader {
    pub fn new(brokers: String, lounge: Arc<Lounge>) -> Self {
        Self {
            brokers,
            lounge,
            unfinished: watch::Sender::new(TOPICS.into()),
        }
    }

    /// True once everything that existed at the start has been read.
    pub fn is_caught_up(&self) -> bool {
        self.unfinished.borrow().is_empty()
    }

    pub async fn run(&self) {
        let [shows, tables, moderation, chat] = TOPICS.map(|topic| self.follow(topic));
        tokio::join!(shows, tables, moderation, chat);
    }

    async fn follow(&self, topic: &'static str) {
        let mut attempt = 0;
        let mut positions = Positions::new();
        loop {
            let error = match self.connect(topic, &positions).await {
                Ok((consumer, partitions)) => {
                    attempt = 0;
                    self.read(&consumer, topic, partitions, &mut positions).await
                }
                Err(error) => error,
            };
            tracing::warn!(topic, %error, "the state cannot be read; trying again");
            tokio::time::sleep(RECONNECT.delay(attempt)).await;
            attempt = attempt.saturating_add(1);
        }
    }

    /// Assigns all partitions of one topic and returns their numbers. After a
    /// broken connection it goes on where it stopped, so nothing is said twice.
    async fn connect(
        &self,
        topic: &'static str,
        positions: &Positions,
    ) -> Result<(Reader, HashSet<i32>), ReadError> {
        let brokers = self.brokers.clone();
        let chat_since = self.lounge.wants_chat_since();
        let positions = positions.clone();
        // librdkafka answers these questions by blocking the calling thread.
        let connecting = tokio::task::spawn_blocking(move || {
            let consumer: Reader = ClientConfig::new()
                .set("bootstrap.servers", brokers)
                // Required by the library, but nothing is ever committed.
                .set("group.id", "realtime-state")
                .set("enable.auto.commit", "false")
                .set("enable.partition.eof", "true")
                .set("auto.offset.reset", "earliest")
                .set("fetch.wait.max.ms", "100")
                .create_with_context(ReaderContext)?;
            let metadata = consumer.fetch_metadata(Some(topic), CLIENT_TIMEOUT)?;
            let partitions: HashSet<i32> = metadata
                .topics()
                .iter()
                .flat_map(|topic| topic.partitions())
                .map(|partition| partition.id())
                .collect();
            if partitions.is_empty() {
                return Err(ReadError::MissingTopic(topic));
            }
            let is_chat = topic == TOPIC_CHAT_MESSAGE;
            let start = if is_chat {
                Offset::Offset(chat_since)
            } else {
                Offset::Beginning
            };
            let mut assignment = TopicPartitionList::new();
            for partition in &partitions {
                assignment.add_partition_offset(topic, *partition, start)?;
            }
            if is_chat {
                // Turns the moment into positions; the end when nothing was said since.
                assignment = consumer.offsets_for_times(assignment, CLIENT_TIMEOUT)?;
            }
            for (partition, next) in &positions {
                if partitions.contains(partition) {
                    assignment.set_partition_offset(topic, *partition, Offset::Offset(*next))?;
                }
            }
            consumer.assign(&assignment)?;
            Ok((consumer, partitions))
        });
        connecting.await.map_err(|_| ReadError::Stopped)?
    }

    async fn read(
        &self,
        consumer: &Reader,
        topic: &'static str,
        mut unfinished: HashSet<i32>,
        positions: &mut Positions,
    ) -> ReadError {
        loop {
            match consumer.recv().await {
                Ok(message) => {
                    positions.insert(message.partition(), message.offset() + 1);
                    if let Err(error) = self.apply(&message) {
                        // One broken message must not stop the state of every other show.
                        let (partition, offset) = (message.partition(), message.offset());
                        tracing::error!(topic, partition, offset, %error, "a message was skipped");
                    }
                }
                Err(KafkaError::PartitionEOF(partition)) => {
                    if unfinished.remove(&partition) && unfinished.is_empty() {
                        tracing::info!(topic, "caught up");
                        self.unfinished.send_modify(|topics| _ = topics.remove(topic));
                    }
                }
                Err(error) if is_temporary(&error) => tracing::warn!(topic, %error, "Kafka is not reachable"),
                Err(error) => return error.into(),
            }
        }
    }

    fn apply(&self, message: &BorrowedMessage<'_>) -> Result<(), MessageError> {
        let key = String::from_utf8_lossy(message.key().unwrap_or_default()).into_owned();
        let body = message.payload();
        match message.topic() {
            TOPIC_SHOW_TIMELINE => {
                let state = body.map(decode::<Timeline>).transpose()?;
                let state = state.map(|message| show_to_domain(message.data)).transpose()?;
                self.lounge.apply_show(&key.into(), state);
            }
            TOPIC_TABLE_STATE => {
                let (show_id, table_id) = key
                    .split_once(':')
                    .ok_or_else(|| MessageError::Key(key.clone()))?;
                let table = body.map(decode::<TableState>).transpose()?;
                let table = table.map(|message| table_to_domain(message.data));
                self.lounge.apply_table(&show_id.into(), &table_id.into(), table);
            }
            TOPIC_MODERATION_STATE => {
                let state = body.map(decode::<ModerationState>).transpose()?;
                self.lounge.apply_moderation(
                    &key.into(),
                    state.map(|message| moderation_to_domain(message.data)),
                );
            }
            TOPIC_CHAT_MESSAGE => {
                let Some(body) = body else { return Ok(()) };
                let posted = decode::<ChatPosted>(body)?.data;
                self.lounge.apply_chat(
                    &posted.show_id.into(),
                    &posted.channel_id.into(),
                    chat_to_domain(posted.entry),
                );
            }
            _ => {}
        }
        Ok(())
    }
}

fn is_temporary(error: &KafkaError) -> bool {
    use rdkafka::types::RDKafkaErrorCode as Code;
    matches!(
        error.rdkafka_error_code(),
        Some(Code::BrokerTransportFailure | Code::AllBrokersDown | Code::OperationTimedOut | Code::Resolve)
    )
}

/// Counts messages that never reached Kafka.
#[derive(Clone, Default)]
pub struct DeliveryReport {
    failures: Arc<AtomicU64>,
}

impl DeliveryReport {
    pub fn failures(&self) -> u64 {
        self.failures.load(Relaxed)
    }
}

impl ClientContext for DeliveryReport {}

impl ProducerContext for DeliveryReport {
    type DeliveryOpaque = ();

    fn delivery(&self, result: &DeliveryResult<'_>, (): ()) {
        if let Err((error, message)) = result {
            self.failures.fetch_add(1, Relaxed);
            tracing::error!(%error, topic = message.topic(), "a message was lost");
        }
    }
}

/// Hands messages to a background thread, so guests never wait for a broker.
pub struct KafkaJournal {
    producer: ThreadedProducer<DeliveryReport>,
    clock: Arc<dyn Clock>,
    identifiers: Arc<dyn IdentifierGenerator>,
    pub report: DeliveryReport,
}

impl KafkaJournal {
    pub fn new(
        brokers: &str,
        clock: Arc<dyn Clock>,
        identifiers: Arc<dyn IdentifierGenerator>,
    ) -> KafkaResult<Self> {
        let report = DeliveryReport::default();
        let producer = ClientConfig::new()
            .set("bootstrap.servers", brokers)
            .set("acks", "all")
            .set("enable.idempotence", "true")
            .set("linger.ms", "5")
            .set("compression.type", "lz4")
            .set("message.timeout.ms", "30000")
            // The Director uses the same way to choose a partition.
            .set("partitioner", "murmur2_random")
            .create_with_context(report.clone())?;
        Ok(Self {
            producer,
            clock,
            identifiers,
            report,
        })
    }

    /// Waits until everything has been delivered. Blocks the calling thread.
    pub fn flush(&self, within: Duration) -> KafkaResult<()> {
        self.producer.flush(within)
    }

    fn send(&self, topic: &str, key: &str, data: Value) -> Result<(), JournalUnavailable> {
        let message = Message {
            message_id: self.identifiers.new_id().to_string(),
            schema_version: SCHEMA_VERSION,
            occurred_at_milliseconds: self.clock.now(),
            data,
        };
        let body = serde_json::to_vec(&message).map_err(|_| JournalUnavailable)?;
        self.producer
            .send(BaseRecord::to(topic).key(key).payload(&body))
            .map_err(|_| JournalUnavailable)
    }
}

impl Journal for KafkaJournal {
    fn record_chat(
        &self,
        show_id: &Identifier,
        channel_id: &Identifier,
        entry: &ChatEntry,
    ) -> Result<(), JournalUnavailable> {
        // One order per channel, and a crowded show spread over all partitions.
        let key = format!("{show_id}:{channel_id}");
        let posted = ChatPosted {
            show_id: show_id.to_string(),
            channel_id: channel_id.to_string(),
            entry: chat_to_contract(entry),
        };
        self.send(
            TOPIC_CHAT_MESSAGE,
            &key,
            serde_json::to_value(posted).map_err(|_| JournalUnavailable)?,
        )
    }

    fn record_attendance(
        &self,
        show_id: &Identifier,
        segment_id: &Identifier,
        performance_id: &Identifier,
        guest_ids: &[Identifier],
    ) -> Result<(), JournalUnavailable> {
        let recorded = AttendanceRecorded {
            show_id: show_id.to_string(),
            segment_id: segment_id.to_string(),
            performance_id: performance_id.to_string(),
            guest_ids: guest_ids.iter().map(ToString::to_string).collect(),
        };
        self.send(
            TOPIC_ATTENDANCE_RECORDED,
            show_id,
            serde_json::to_value(recorded).map_err(|_| JournalUnavailable)?,
        )
    }

    fn record_moment(
        &self,
        show_id: &Identifier,
        at: Milliseconds,
        performance_id: Option<&Identifier>,
        pulse: &Pulse,
    ) -> Result<(), JournalUnavailable> {
        let moment = RoomMoment {
            show_id: show_id.to_string(),
            at_milliseconds: at,
            performance_id: performance_id.map(ToString::to_string),
            pulse: pulse_to_contract(pulse),
        };
        self.send(
            TOPIC_ROOM_MOMENT,
            show_id,
            serde_json::to_value(moment).map_err(|_| JournalUnavailable)?,
        )
    }
}
