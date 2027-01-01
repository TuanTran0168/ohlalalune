//! Real sockets in front of the real application, and real Kafka and Redis
//! behind it when their addresses are given.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use ohlalalune_contracts::kafka::{
    TOPIC_ATTENDANCE_RECORDED, TOPIC_CHAT_MESSAGE, TOPIC_MODERATION_STATE, TOPIC_SHOW_TIMELINE,
    TOPIC_TABLE_STATE,
};
use ohlalalune_contracts::redis as names;
use rdkafka::admin::{AdminClient, AdminOptions, NewTopic, TopicReplication};
use rdkafka::producer::{FutureProducer, FutureRecord};
use rdkafka::types::RDKafkaErrorCode;
use rdkafka::ClientConfig;
use realtime_adapters::encoding::JsonEncoder;
use realtime_adapters::kafka::{KafkaJournal, StateReader};
use realtime_adapters::live::LiveServer;
use realtime_adapters::system::{SystemClock, TimeOrderedIdentifiers};
use realtime_adapters::tokens::{AdmissionVerifier, InvalidAdmission};
use realtime_adapters::{mapping, redis as store};
use realtime_application::ports::{Admission, Clock, IdentifierGenerator};
use realtime_application::{Lounge, Services};
use realtime_domain::chat::ModerationChain;
use serde_json::{json, Value};
use tokio::net::{TcpListener, TcpStream};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

const TEST_PARTITIONS: i32 = 3;

struct Setup {
    kafka: String,
    redis: String,
}

/// `None`, and the test is skipped, when there are no servers to test against.
fn setup() -> Option<Setup> {
    let read = |name| std::env::var(name).ok();
    Some(Setup {
        kafka: read("TEST_KAFKA_BROKERS")?,
        redis: read("TEST_REDIS_URL")?,
    })
}

/// Tokens look like `show guest`; signatures have their own test.
struct Trusting;

impl AdmissionVerifier for Trusting {
    fn verify(&self, token: &str) -> Result<Admission, InvalidAdmission> {
        let (show, guest) = token.split_once(' ').ok_or(InvalidAdmission)?;
        Ok(Admission {
            show_id: show.into(),
            guest_id: guest.into(),
            display_name: guest.split('-').next().unwrap().into(),
            area_id: "area-1".into(),
            can_chat: true,
            is_companion: false,
        })
    }
}

struct Instance {
    address: String,
    reader: Arc<StateReader>,
    live: Arc<LiveServer>,
}

async fn start(name: &str, setup: &Setup) -> Instance {
    let clock: Arc<dyn Clock> = Arc::new(SystemClock);
    let identifiers: Arc<dyn IdentifierGenerator> = Arc::new(TimeOrderedIdentifiers);
    let journal = KafkaJournal::new(&setup.kafka, clock.clone(), identifiers.clone()).unwrap();
    let (redis, tasks) = store::connect(&setup.redis, name.into()).unwrap();
    let redis = Arc::new(redis);
    let services = Services {
        instance_id: name.into(),
        clock: clock.clone(),
        identifiers,
        encoder: Arc::new(JsonEncoder),
        pulse: redis.clone(),
        presence: redis.clone(),
        journal: Arc::new(journal),
        archive: redis.clone(),
        reporter: redis,
        gestures: mapping::gesture_catalogue().unwrap(),
        moderation: ModerationChain::new(&[]),
        corrections: Default::default(),
    };
    let lounge = Lounge::new(services, 100);
    let reader = Arc::new(StateReader::new(setup.kafka.clone(), lounge.clone()));
    let live = LiveServer::new(lounge, Arc::new(Trusting), clock);
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("ws://{}/live", listener.local_addr().unwrap());
    let router = live.router();
    tokio::spawn(async move { axum::serve(listener, router).await });
    tokio::spawn(tasks.run());
    let running = reader.clone();
    tokio::spawn(async move { running.run().await });
    Instance {
        address,
        reader,
        live,
    }
}

struct Browser(WebSocketStream<MaybeTlsStream<TcpStream>>);

impl Browser {
    async fn open(instance: &Instance) -> Self {
        Self(connect_async(&instance.address).await.unwrap().0)
    }

    async fn say(&mut self, kind: &str, data: Value) {
        self.0
            .send(Message::text(json!({ "type": kind, "data": data }).to_string()))
            .await
            .unwrap();
    }

    async fn enter(instance: &Instance, show: &str, guest: &str) -> (Self, Value) {
        let mut browser = Self::open(instance).await;
        browser
            .say(
                "authenticate",
                json!({ "admissionToken": format!("{show} {guest}") }),
            )
            .await;
        let welcome = browser.hear("welcome", |_| true).await;
        (browser, welcome)
    }

    async fn hear(&mut self, kind: &str, accept: impl Fn(&Value) -> bool) -> Value {
        let search = async {
            while let Some(message) = self.0.next().await {
                let Message::Text(text) = message.unwrap() else {
                    continue;
                };
                let mut message: Value = serde_json::from_str(&text).unwrap();
                assert!(message["serverTimeMilliseconds"].is_i64());
                if message["type"] == kind && accept(&message["data"]) {
                    return message["data"].take();
                }
            }
            panic!("closed before {kind}");
        };
        tokio::time::timeout(Duration::from_secs(20), search)
            .await
            .unwrap_or_else(|_| panic!("no {kind}"))
    }

    /// The code of the close frame, if the server sent one.
    async fn closed(&mut self) -> Option<u16> {
        while let Some(Ok(message)) = self.0.next().await {
            if let Message::Close(frame) = message {
                return frame.map(|frame| frame.code.into());
            }
        }
        None
    }
}

fn new_id() -> String {
    TimeOrderedIdentifiers.new_id().to_string()
}

fn envelope(data: Value) -> String {
    json!({ "messageId": new_id(), "schemaVersion": 1, "occurredAtMilliseconds": 1, "data": data })
        .to_string()
}

fn show(show_id: &str, revision: i64) -> String {
    let now = SystemClock.now();
    envelope(json!({
        "showId": show_id, "revision": revision, "title": "Đêm thử", "status": "scheduled", "mode": "once",
        "sceneryKeys": ["velvet_room"], "scenes": {},
        "doorsOpenAtMilliseconds": now - 60_000, "startsAtMilliseconds": now - 30_000,
        "totalDurationMilliseconds": 600_000,
        "segments": [{ "id": "s1", "kind": "song", "offsetMilliseconds": 0, "durationMilliseconds": 600_000, "performanceId": "p1" }],
        "performances": {},
    }))
}

struct Director(FutureProducer);

impl Director {
    fn new(setup: &Setup) -> Self {
        Self(
            ClientConfig::new()
                .set("bootstrap.servers", &setup.kafka)
                .create()
                .unwrap(),
        )
    }

    /// A real Director does this before anything else starts.
    async fn create_topics(&self, setup: &Setup) {
        let administrator: AdminClient<_> = ClientConfig::new()
            .set("bootstrap.servers", &setup.kafka)
            .create()
            .unwrap();
        let topics = [
            TOPIC_SHOW_TIMELINE,
            TOPIC_TABLE_STATE,
            TOPIC_MODERATION_STATE,
            TOPIC_CHAT_MESSAGE,
            TOPIC_ATTENDANCE_RECORDED,
        ]
        .map(|name| NewTopic::new(name, TEST_PARTITIONS, TopicReplication::Fixed(1)));
        for outcome in administrator
            .create_topics(&topics, &AdminOptions::new())
            .await
            .unwrap()
        {
            assert!(
                matches!(outcome, Ok(_) | Err((_, RDKafkaErrorCode::TopicAlreadyExists))),
                "{outcome:?}"
            );
        }
    }

    async fn announce(&self, topic: &str, key: &str, body: Option<&str>) {
        let mut record = FutureRecord::<str, str>::to(topic).key(key);
        record.payload = body;
        self.0.send(record, Duration::from_secs(5)).await.unwrap();
    }
}

async fn wait_until_ready(instance: &Instance) {
    for _ in 0..200 {
        if instance.reader.is_caught_up() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    panic!("the state was never complete");
}

#[tokio::test(flavor = "multi_thread")]
async fn two_instances_one_evening() {
    let Some(setup) = setup() else { return };
    let director = Director::new(&setup);
    director.create_topics(&setup).await;
    let (show_id, table_id) = (new_id(), new_id());
    let (anna, binh) = (format!("Anna-{}", new_id()), format!("Binh-{}", new_id()));
    // One message nobody can read must not hide the ones behind it.
    director
        .announce(TOPIC_SHOW_TIMELINE, &show_id, Some("{broken"))
        .await;
    director
        .announce(TOPIC_SHOW_TIMELINE, &show_id, Some(&show(&show_id, 1)))
        .await;

    let (one, two) = (format!("one-{show_id}"), format!("two-{show_id}"));
    let (one, two) = tokio::join!(start(&one, &setup), start(&two, &setup));
    tokio::join!(wait_until_ready(&one), wait_until_ready(&two));

    let (mut anna_browser, welcome) = Browser::enter(&one, &show_id, &anna).await;
    assert_eq!(welcome["cue"]["current"]["segmentId"], "s1");
    assert_eq!(welcome["content"]["title"], "Đêm thử");
    let (mut binh_browser, _) = Browser::enter(&two, &show_id, &binh).await;
    binh_browser
        .hear("room_pulse", |pulse| pulse["audienceCount"] == 2)
        .await;

    anna_browser
        .say("clock_ping", json!({ "clientSentAtMilliseconds": 12.5 }))
        .await;
    let pong = anna_browser.hear("clock_pong", |_| true).await;
    assert_eq!(pong["clientSentAtMilliseconds"], 12.5);
    anna_browser
        .say("gesture", json!({ "key": "phone_light", "isActive": true }))
        .await;
    binh_browser
        .hear("room_pulse", |pulse| {
            pulse["gestures"]["phone_light"]["share"] == 0.5
        })
        .await;

    let seat =
        |number: u32, guest: &str| json!({ "chairNumber": number, "guestId": guest, "displayName": guest });
    let table = envelope(json!({
        "showId": show_id, "tableId": table_id, "revision": 1, "tableNumber": 7, "position": "middle",
        "areaId": "area-3", "seats": [seat(1, &anna), seat(2, &binh)],
    }));
    director
        .announce(TOPIC_TABLE_STATE, &format!("{show_id}:{table_id}"), Some(&table))
        .await;
    let (seen_by_anna, _) = tokio::join!(
        anna_browser.hear("table", |data| data["table"]["tableNumber"] == 7),
        binh_browser.hear("table", |data| data["table"]["tableNumber"] == 7)
    );
    assert_eq!(seen_by_anna["table"]["seats"].as_array().unwrap().len(), 2);
    anna_browser.say("gesture", json!({ "key": "clink_glass" })).await;
    let clink = binh_browser.hear("table_gesture", |_| true).await;
    assert_eq!(clink["displayName"], "Anna");

    anna_browser
        .say(
            "chat_message",
            json!({ "clientMessageId": "c1", "scope": "table", "text": "Cụng ly nào" }),
        )
        .await;
    let message = binh_browser.hear("chat_message", |_| true).await;
    assert_eq!(
        (&message["text"], &message["scope"]),
        (&json!("Cụng ly nào"), &json!("table"))
    );
    let mut redis = redis::Client::open(setup.redis.as_str())
        .unwrap()
        .get_connection()
        .unwrap();
    let key = names::archived_chat_key(message["chatMessageId"].as_str().unwrap());
    let archived: String = redis::Cmd::get(key).query(&mut redis).unwrap();
    assert_eq!(
        serde_json::from_str::<names::ArchivedChat>(&archived)
            .unwrap()
            .show_id,
        show_id
    );

    let muted = envelope(json!({
        "guestId": anna, "revision": 1, "mutedUntilMilliseconds": SystemClock.now() + 60_000, "blockedGuestIds": [],
    }));
    director
        .announce(TOPIC_MODERATION_STATE, &anna, Some(&muted))
        .await;
    let removed = binh_browser.hear("chat_removed", |_| true).await;
    assert_eq!(removed["chatMessageIds"][0], message["chatMessageId"]);

    // Somebody new learns everything from the log, without asking the Director.
    let third = start(&format!("three-{show_id}"), &setup).await;
    wait_until_ready(&third).await;
    let (_, welcome) = Browser::enter(&third, &show_id, &binh).await;
    assert_eq!(welcome["table"]["tableNumber"], 7);

    // A guest who says goodbye gets an answer, or a browser would keep waiting.
    let (mut leaving, _) = Browser::enter(&two, &show_id, &binh).await;
    leaving.0.send(Message::Close(None)).await.unwrap();
    let answer = tokio::time::timeout(Duration::from_secs(2), leaving.0.next())
        .await
        .expect("no goodbye");
    assert!(matches!(answer, Some(Ok(Message::Close(_)))), "{answer:?}");

    // The next revision, then the end: everything of this test is cleaned up.
    director
        .announce(TOPIC_SHOW_TIMELINE, &show_id, Some(&show(&show_id, 2)))
        .await;
    anna_browser.hear("stage_cue", |cue| cue["order"][0] == 2).await;
    director.announce(TOPIC_SHOW_TIMELINE, &show_id, None).await;
    director
        .announce(TOPIC_TABLE_STATE, &format!("{show_id}:{table_id}"), None)
        .await;
    director.announce(TOPIC_MODERATION_STATE, &anna, None).await;
    assert_eq!(binh_browser.closed().await, Some(1_001));
}

#[tokio::test(flavor = "multi_thread")]
async fn a_room_of_one_instance_is_quiet_until_another_one_opens_it() {
    let Some(setup) = setup() else { return };
    let director = Director::new(&setup);
    director.create_topics(&setup).await;
    let show_id = new_id();
    director
        .announce(TOPIC_SHOW_TIMELINE, &show_id, Some(&show(&show_id, 1)))
        .await;
    let (one, two) = (format!("one-{show_id}"), format!("two-{show_id}"));
    let (one, two) = tokio::join!(start(&one, &setup), start(&two, &setup));
    tokio::join!(wait_until_ready(&one), wait_until_ready(&two));

    let (mut anna, _) = Browser::enter(&one, &show_id, "Anna").await;
    anna.say("gesture", json!({ "key": "phone_light", "isActive": true }))
        .await;
    anna.hear("room_pulse", |pulse| {
        pulse["gestures"]["phone_light"]["share"] == 1.0
    })
    .await;
    tokio::time::sleep(UNTIL_IT_IS_QUIET).await;
    let sent = spoken_about(&setup, &show_id).await;
    assert_eq!(sent, 0, "nobody else was there");

    // Binh does nothing, and still sees the light that was on before.
    let (mut binh, _) = Browser::enter(&two, &show_id, "Binh").await;
    let seen = binh.hear("room_pulse", |pulse| {
        pulse["gestures"]["phone_light"]["share"] == 0.5
    });
    tokio::time::timeout(Duration::from_secs(5), seen)
        .await
        .expect("the other instance was not told");
    director.announce(TOPIC_SHOW_TIMELINE, &show_id, None).await;
}

const UNTIL_IT_IS_QUIET: Duration = Duration::from_secs(1);
/// A light that is on would be told once a second.
const LISTEN_FOR: Duration = Duration::from_millis(2_500);

/// How much is told about a room. A room that is quiet does not ask again for a
/// while, so this listener is not noticed.
async fn spoken_about(setup: &Setup, show_id: &str) -> usize {
    let client = redis::Client::open(setup.redis.as_str()).unwrap();
    let mut listener = client.get_async_pubsub().await.unwrap();
    listener.subscribe(names::pulse_channel(show_id)).await.unwrap();
    let mut count = 0;
    let mut messages = listener.on_message();
    let listening = async {
        while messages.next().await.is_some() {
            count += 1;
        }
    };
    let _ = tokio::time::timeout(LISTEN_FOR, listening).await;
    count
}

#[tokio::test(flavor = "multi_thread")]
async fn bad_manners_end_the_connection_and_only_that_one() {
    // Neither Kafka nor Redis exists here: the door itself must still work.
    let nowhere = Setup {
        kafka: "127.0.0.1:1".into(),
        redis: "redis://127.0.0.1:1".into(),
    };
    let instance = start("lonely", &nowhere).await;
    let ping = json!({ "type": "clock_ping", "data": { "clientSentAtMilliseconds": 1 } }).to_string();
    let sign_in =
        |token: &str| json!({ "type": "authenticate", "data": { "admissionToken": token } }).to_string();
    let cases = [
        ("no introduction", ping, "unauthenticated"),
        ("bad token", sign_in("nonsense"), "unauthenticated"),
        ("unknown show", sign_in("nowhere guest"), "show_not_found"),
        ("not JSON", "hello".to_owned(), "unauthenticated"),
    ];
    for (name, first_message, code) in cases {
        let mut browser = Browser::open(&instance).await;
        browser.0.send(Message::text(first_message)).await.unwrap();
        assert_eq!(browser.hear("error", |_| true).await["code"], code, "{name}");
        assert_eq!(browser.closed().await, Some(4_000), "{name}");
    }
    let mut silent = Browser::open(&instance).await;
    let started = tokio::time::Instant::now();
    assert_eq!(silent.closed().await, Some(4_000));
    assert!((4..8).contains(&started.elapsed().as_secs()));

    instance.live.drain();
    assert!(
        connect_async(&instance.address).await.is_err(),
        "a draining instance takes nobody new"
    );
}
