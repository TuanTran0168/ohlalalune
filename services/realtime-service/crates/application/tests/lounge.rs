//! The room seen from the outside, on Tokio's paused clock: minutes of a show
//! pass in milliseconds and every run is the same.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use async_trait::async_trait;
use bytes::Bytes;
use realtime_application::events::{
    ChatEntry, ChatScope, ClientCommand, Frame, Pulse, ServerEvent, TableGesture,
};
use realtime_application::ports::*;
use realtime_application::statistics::InstanceStatus;
use realtime_application::{JoinError, Lounge, Services, Session, ShowState};
use realtime_domain::chat::ModerationChain;
use realtime_domain::gestures::{Aggregation, GestureDefinition, RateLimit};
use realtime_domain::playback::{PlaybackReport, PlayerState};
use realtime_domain::room::{Moderation, Seat, Table};
use realtime_domain::timeline::{Segment, SegmentKind, ShowMode, ShowStatus, Timeline};
use realtime_domain::{Identifier, Milliseconds};
use tokio::sync::mpsc;
use tokio::time::{timeout, Instant};

const DOORS_OPEN_AT: Milliseconds = 1_000_000;
const STARTS_AT: Milliseconds = DOORS_OPEN_AT + 10_000;
const SONG: Milliseconds = 60_000;

struct FakeClock(Instant);

impl Clock for FakeClock {
    fn now(&self) -> Milliseconds {
        DOORS_OPEN_AT + self.0.elapsed().as_millis() as Milliseconds
    }
}

#[derive(Default)]
struct Counting(AtomicU64);

impl IdentifierGenerator for Counting {
    fn new_id(&self) -> Identifier {
        format!("message-{}", self.0.fetch_add(1, Relaxed)).into()
    }
}

struct DebugEncoder;

impl Encoder for DebugEncoder {
    fn encode(&self, event: &ServerEvent, _: Milliseconds) -> Frame {
        Bytes::from(format!("{event:?}"))
    }
}

/// Everything that instances share in production: Redis and Kafka.
#[derive(Default)]
struct World {
    listeners: Mutex<Vec<(Identifier, mpsc::Sender<Arc<Contribution>>)>>,
    online: Mutex<HashMap<Identifier, (Milliseconds, bool)>>,
    chat: Mutex<Vec<(Identifier, ChatEntry)>>,
    attendance: Mutex<Vec<(Identifier, usize)>>,
    moments: Mutex<Vec<(Milliseconds, Option<Identifier>, Pulse)>>,
}

struct Instance {
    id: Identifier,
    world: Arc<World>,
}

impl PulseTopology for Instance {
    fn publish(&self, contribution: Contribution) {
        let contribution = Arc::new(contribution);
        for (id, listener) in self.world.listeners.lock().unwrap().iter() {
            if *id != self.id {
                let _ = listener.try_send(contribution.clone());
            }
        }
    }

    fn join(&self, _: &Identifier) -> mpsc::Receiver<Arc<Contribution>> {
        let (sender, receiver) = mpsc::channel(64);
        self.world
            .listeners
            .lock()
            .unwrap()
            .push((self.id.clone(), sender));
        receiver
    }
}

#[async_trait]
impl Presence for Instance {
    async fn refresh(
        &self,
        _: &Identifier,
        guests: Vec<Attendee>,
        _: Milliseconds,
        expires_at: Milliseconds,
    ) -> Result<(), PresenceUnavailable> {
        let mut online = self.world.online.lock().unwrap();
        let mark = |guest: Attendee| (guest.guest_id, (expires_at, guest.is_companion));
        online.extend(guests.into_iter().map(mark));
        Ok(())
    }

    async fn count(&self, _: &Identifier, now: Milliseconds) -> Result<Audience, PresenceUnavailable> {
        let online = self.world.online.lock().unwrap();
        let here = || online.values().filter(|(expires, _)| *expires > now);
        Ok(Audience {
            total: here().count() as u64,
            companions: here().filter(|(_, is_companion)| *is_companion).count() as u64,
        })
    }
}

impl Journal for Instance {
    fn record_chat(
        &self,
        _: &Identifier,
        channel: &Identifier,
        entry: &ChatEntry,
    ) -> Result<(), JournalUnavailable> {
        self.world
            .chat
            .lock()
            .unwrap()
            .push((channel.clone(), entry.clone()));
        Ok(())
    }

    fn record_attendance(
        &self,
        _: &Identifier,
        segment_id: &Identifier,
        _: &Identifier,
        guests: &[Identifier],
    ) -> Result<(), JournalUnavailable> {
        self.world
            .attendance
            .lock()
            .unwrap()
            .push((segment_id.clone(), guests.len()));
        Ok(())
    }

    fn record_moment(
        &self,
        _: &Identifier,
        at: Milliseconds,
        performance_id: Option<&Identifier>,
        pulse: &Pulse,
    ) -> Result<(), JournalUnavailable> {
        let moment = (at, performance_id.cloned(), pulse.clone());
        self.world.moments.lock().unwrap().push(moment);
        Ok(())
    }
}

impl ChatArchive for Instance {
    fn keep(&self, _: &Identifier, _: &ChatEntry) {}
}

#[async_trait]
impl InstanceReporter for Instance {
    async fn report(&self, _: InstanceStatus) {}
}

fn gesture(key: &str, aggregation: Aggregation, available_in: &[SegmentKind]) -> GestureDefinition {
    GestureDefinition {
        key: key.into(),
        aggregations: vec![aggregation],
        limit: RateLimit { count: 8, per: 1_000 },
        available_in: available_in.iter().copied().collect(),
    }
}

fn instance(name: &str, world: &Arc<World>, started: Instant) -> Arc<Lounge> {
    let port = Arc::new(Instance {
        id: name.into(),
        world: world.clone(),
    });
    let song = [SegmentKind::Song];
    let services = Services {
        instance_id: name.into(),
        clock: Arc::new(FakeClock(started)),
        identifiers: Arc::<Counting>::default(),
        encoder: Arc::new(DebugEncoder),
        pulse: port.clone(),
        presence: port.clone(),
        journal: port.clone(),
        archive: port.clone(),
        reporter: port,
        gestures: vec![
            gesture("clap", Aggregation::Rate, &song),
            gesture("light", Aggregation::Share, &song),
            gesture(
                "clink",
                Aggregation::Table,
                &[SegmentKind::Waiting, SegmentKind::Song],
            ),
        ],
        moderation: ModerationChain::new(&["badword"]),
        corrections: Default::default(),
    };
    let lounge = Lounge::new(services, 100_000);
    lounge.apply_show(&"show".into(), Some(show(1, 2)));
    lounge
}

fn show(revision: i64, songs: i64) -> ShowState {
    let segments = (0..songs).map(|index| Segment {
        id: format!("song-{index}").into(),
        kind: SegmentKind::Song,
        offset: index * SONG,
        duration: SONG,
        performance_id: Some(format!("performance-{index}").into()),
        staging_mode: None,
        singer_key: None,
        costume_key: None,
        caption: None,
        encore_share: None,
    });
    let timeline = Timeline {
        show_id: "show".into(),
        revision,
        status: ShowStatus::Scheduled,
        mode: ShowMode::Once,
        scenery_keys: vec!["wharf".into()],
        day_parts: vec![],
        doors_open_at: DOORS_OPEN_AT,
        starts_at: STARTS_AT,
        segments: segments.collect(),
    };
    ShowState {
        timeline,
        content: format!("content-{revision}").into(),
    }
}

fn admission(guest: &str) -> Admission {
    Admission {
        show_id: "show".into(),
        guest_id: guest.into(),
        display_name: guest.into(),
        area_id: "area-1".into(),
        can_chat: true,
        is_companion: false,
    }
}

fn companion(name: &str) -> Admission {
    Admission {
        is_companion: true,
        ..admission(name)
    }
}

fn join(lounge: &Arc<Lounge>, guest: &str) -> Session {
    lounge.join(admission(guest)).unwrap().0
}

fn table(revision: i64, guests: &[&str]) -> Table {
    let seats = guests.iter().zip(1..).map(|(guest, chair_number)| Seat {
        chair_number,
        guest_id: (*guest).into(),
        display_name: (*guest).into(),
    });
    Table {
        show_id: "show".into(),
        id: "table".into(),
        revision,
        number: 4,
        position: "middle".into(),
        area_id: "area-2".into(),
        seats: seats.collect(),
    }
}

/// Waits until a frame that contains `text` arrives.
async fn expect(session: &mut Session, text: &str) -> String {
    let search = async {
        loop {
            let frame = session.next_frame().await.expect("the connection was closed");
            let frame = String::from_utf8(frame.to_vec()).unwrap();
            if frame.contains(text) {
                return frame;
            }
        }
    };
    timeout(Duration::from_secs(300), search)
        .await
        .unwrap_or_else(|_| panic!("{text} never arrived"))
}

/// Everything that arrives within `period`.
async fn collect(session: &mut Session, period: Duration) -> String {
    let mut all = String::new();
    let deadline = Instant::now() + period;
    while let Ok(Some(frame)) = tokio::time::timeout_at(deadline, session.next_frame()).await {
        all.push_str(std::str::from_utf8(&frame).unwrap());
        all.push('\n');
    }
    all
}

fn act(key: &str, is_active: Option<bool>) -> ClientCommand {
    ClientCommand::Gesture {
        key: key.into(),
        is_active,
    }
}

fn say(scope: ChatScope, text: &str) -> ClientCommand {
    ClientCommand::Chat {
        client_message_id: "client".into(),
        scope,
        text: text.into(),
    }
}

#[tokio::test(start_paused = true)]
async fn a_guest_faster_than_the_log_waits_for_the_show() {
    let lounge = instance("alone", &Arc::default(), Instant::now());
    lounge.apply_show(&"show".into(), None);
    let early = tokio::spawn({
        let lounge = lounge.clone();
        async move { lounge.join_when_known(admission("early")).await.is_ok() }
    });
    tokio::time::sleep(Duration::from_secs(2)).await;
    assert!(!early.is_finished());
    lounge.apply_show(&"show".into(), Some(show(1, 2)));
    assert!(early.await.unwrap());

    let nowhere = Admission {
        show_id: "elsewhere".into(),
        ..admission("lost")
    };
    assert!(matches!(
        lounge.join_when_known(nowhere).await,
        Err(JoinError::ShowNotFound)
    ));
}

#[tokio::test(start_paused = true)]
async fn cues_arrive_on_time_and_attendance_is_written_down() {
    let world = Arc::<World>::default();
    let started = Instant::now();
    let lounge = instance("one", &world, started);
    let (mut session, welcome) = lounge.join(admission("early")).unwrap();
    let welcome = String::from_utf8(welcome.to_vec()).unwrap();
    assert!(
        welcome.contains("kind: Waiting") && welcome.contains("content-1"),
        "{welcome}"
    );

    expect(&mut session, "order: [1, 0, 0]").await;
    let lateness = started.elapsed() - Duration::from_secs(10);
    assert!(
        lateness < Duration::from_millis(20),
        "the first song was {lateness:?} late"
    );

    // Somebody who arrives for the last seconds has not heard the song.
    tokio::time::sleep(Duration::from_secs(50)).await;
    let late = join(&lounge, "late");
    expect(&mut session, "order: [1, 0, 1]").await;
    drop(late);
    // Heard 55 of 60 seconds, then went home before the end.
    tokio::time::sleep(Duration::from_secs(55)).await;
    drop(session);
    let mut last = join(&lounge, "last");
    expect(&mut last, "Finished").await;
    assert_eq!(
        *world.attendance.lock().unwrap(),
        [("song-0".into(), 1), ("song-1".into(), 1)]
    );
}

#[tokio::test(start_paused = true)]
async fn a_room_that_never_closes_writes_down_every_round() {
    let world = Arc::<World>::default();
    let lounge = instance("one", &world, Instant::now());
    let open_around_the_clock = |revision| {
        let mut room = show(revision, 1);
        room.timeline.mode = ShowMode::Loop;
        room
    };
    lounge.apply_show(&"show".into(), Some(open_around_the_clock(2)));
    let mut anna = join(&lounge, "anna");
    let _simulated = lounge.join(companion("simulated")).unwrap().0;
    expect(&mut anna, "order: [2, 0, 0]").await;

    // The staff changes the room in the middle of a song, which goes on.
    tokio::time::sleep(Duration::from_secs(40)).await;
    lounge.apply_show(&"show".into(), Some(open_around_the_clock(3)));
    expect(&mut anna, "order: [3, 0, 0]").await;
    assert!(world.attendance.lock().unwrap().is_empty());

    expect(&mut anna, "order: [3, 1, 0]").await;
    expect(&mut anna, "order: [3, 2, 0]").await;
    assert_eq!(
        *world.attendance.lock().unwrap(),
        [("song-0".into(), 1), ("song-0".into(), 1)]
    );
}

#[tokio::test(start_paused = true)]
async fn a_new_revision_reaches_everybody_and_an_old_one_nobody() {
    let world = Arc::<World>::default();
    let lounge = instance("one", &world, Instant::now());
    let mut session = join(&lounge, "guest");
    lounge.apply_show(&"show".into(), Some(show(3, 4)));
    lounge.apply_show(&"show".into(), Some(show(2, 1)));
    let received = collect(&mut session, Duration::from_secs(1)).await;
    let (content, cue) = (
        received.find("content-3").unwrap(),
        received.find("order: [3, 0, -1]").unwrap(),
    );
    assert!(content < cue, "content must arrive before the cue that needs it");
    assert!(!received.contains("content-2"));

    lounge.apply_show(&"show".into(), None);
    while session.next_frame().await.is_some() {}
    drop(session);
    assert!(matches!(
        lounge.join(admission("guest")),
        Err(JoinError::ShowNotFound)
    ));
}

#[tokio::test(start_paused = true)]
async fn simulated_guests_fill_the_room_and_leave_no_trace() {
    let world = Arc::<World>::default();
    let started = Instant::now();
    let (one, two) = (instance("one", &world, started), instance("two", &world, started));
    let mut simulated = one.join(companion("simulated")).unwrap().0;
    expect(&mut simulated, "order: [1, 0, 0]").await;
    simulated.handle(act("light", Some(true)));
    tokio::time::sleep(Duration::from_secs(15)).await;
    assert!(
        world.moments.lock().unwrap().is_empty(),
        "nobody was there who could feel anything"
    );

    let mut anna = join(&two, "anna");
    expect(&mut anna, "audience_count: Some(2), companion_count: 1").await;
    expect(&mut anna, "share: Some(0.5)").await;
    simulated.handle(say(ChatScope::Area, "chào bạn"));
    assert!(world.chat.lock().unwrap()[0].1.is_companion);

    tokio::time::sleep(Duration::from_secs(20)).await;
    let moments = world.moments.lock().unwrap().clone();
    assert!(!moments.is_empty());
    for (_, _, pulse) in moments {
        assert_eq!(pulse.audience_count, Some(1));
        assert!(pulse.levels.is_empty(), "{pulse:?}");
    }
    expect(&mut anna, "order: [1, 0, 1]").await;
    let heard: usize = world
        .attendance
        .lock()
        .unwrap()
        .iter()
        .map(|(_, count)| count)
        .sum();
    assert_eq!(heard, 1);
}

#[tokio::test(start_paused = true)]
async fn two_instances_feel_like_one_room() {
    let world = Arc::<World>::default();
    let started = Instant::now();
    let (one, two) = (instance("one", &world, started), instance("two", &world, started));
    let (mut anna, mut binh) = (join(&one, "anna"), join(&two, "binh"));
    anna.handle(act("clap", None)); // the show has not started: ignored
    expect(&mut anna, "order: [1, 0, 0]").await;
    expect(&mut binh, "audience_count: Some(2)").await;
    assert_eq!(one.statistics.gestures_dropped.value(), 1);

    anna.handle(act("light", Some(true)));
    expect(&mut binh, "share: Some(0.5)").await;
    // It stays on although Anna sends nothing more.
    let quiet = collect(&mut binh, Duration::from_secs(5)).await;
    assert!(!quiet.contains("Pulse"), "{quiet}");
    drop(anna);
    expect(&mut binh, "levels: []").await;

    let mut anna = join(&one, "anna");
    for _ in 0..8 {
        anna.handle(act("clap", None));
    }
    expect(&mut binh, "rate: Some(1.0)").await;
}

#[tokio::test(start_paused = true)]
async fn steady_applause_is_heard_by_the_other_instance_all_the_time() {
    let world = Arc::<World>::default();
    let started = Instant::now();
    let (one, two) = (instance("one", &world, started), instance("two", &world, started));
    let (mut anna, mut binh) = (join(&one, "anna"), join(&two, "binh"));
    expect(&mut anna, "order: [1, 0, 0]").await;
    // The same number of claps in every pulse, which is easily taken for silence.
    let clapping = async {
        for _ in 0..40 {
            anna.handle(act("clap", None));
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    };
    let ((), heard) = tokio::join!(clapping, collect(&mut binh, Duration::from_secs(9)));
    let first = heard.find("(\"clap\"").expect("the applause never arrived");
    assert!(!heard[first..].contains("levels: []"), "{heard}");
}

#[tokio::test(start_paused = true)]
async fn a_second_tab_or_a_reconnect_gives_no_second_voice() {
    let world = Arc::<World>::default();
    let lounge = instance("one", &world, Instant::now());
    let (mut anna, mut again, mut binh) = (
        join(&lounge, "anna"),
        join(&lounge, "anna"),
        join(&lounge, "binh"),
    );
    assert!(anna.handle(say(ChatScope::Area, "Chào cả nhà")).is_none());
    let answer = again.handle(say(ChatScope::Area, "Lại là mình")).unwrap();
    assert!(std::str::from_utf8(&answer).unwrap().contains("TooFast"));
    drop((anna, again));
    let (mut anna, mut again) = (join(&lounge, "anna"), join(&lounge, "anna"));
    let answer = anna.handle(say(ChatScope::Area, "Vẫn là mình")).unwrap();
    assert!(std::str::from_utf8(&answer).unwrap().contains("TooFast"));
    tokio::time::sleep(Duration::from_secs(3)).await;
    let answer = anna.handle(say(ChatScope::Area, "Chào cả nhà")).unwrap();
    assert!(std::str::from_utf8(&answer).unwrap().contains("Repeated"));

    // One guest holds one light, however many tabs are open.
    expect(&mut binh, "order: [1, 0, 0]").await;
    anna.handle(act("light", Some(true)));
    again.handle(act("light", Some(true)));
    let pulse = expect(&mut binh, "light").await;
    assert!(pulse.contains("share: Some(0.5)"), "{pulse}");
    drop(anna);
    let quiet = collect(&mut binh, Duration::from_secs(3)).await;
    assert!(
        !quiet.contains("levels: []"),
        "the other tab still holds it: {quiet}"
    );
    drop(again);
    expect(&mut binh, "levels: []").await;
}

#[tokio::test(start_paused = true)]
async fn table_news_stay_at_the_table() {
    let world = Arc::<World>::default();
    let started = Instant::now();
    let (one, two) = (instance("one", &world, started), instance("two", &world, started));
    let (mut anna, mut binh, mut chi) = (join(&one, "anna"), join(&two, "binh"), join(&two, "chi"));
    for lounge in [&one, &two] {
        lounge.apply_table(
            &"show".into(),
            &"table".into(),
            Some(table(1, &["anna", "binh", "dung"])),
        );
    }
    expect(&mut binh, "Table(Some(").await;
    let mut dung = join(&one, "dung"); // next to Anna, on the same instance
    anna.handle(act("clink", None));
    let gesture = TableGesture {
        table_id: "table".into(),
        key: "clink".into(),
        guest_id: "anna".into(),
        display_name: "anna".into(),
    };
    expect(&mut binh, &format!("{gesture:?}")).await;
    expect(&mut dung, &format!("{gesture:?}")).await;
    for (name, session) in [("anna", &mut anna), ("chi", &mut chi)] {
        assert!(
            !collect(session, Duration::from_secs(2))
                .await
                .contains("TableGesture"),
            "{name}"
        );
    }

    two.apply_table(&"show".into(), &"table".into(), Some(table(2, &["anna"])));
    expect(&mut binh, "Table(None)").await;
}

#[tokio::test(start_paused = true)]
async fn chat_reaches_the_right_people_and_nobody_else() {
    let world = Arc::<World>::default();
    let lounge = instance("one", &world, Instant::now());
    let (mut anna, mut binh, mut chi) = (join(&lounge, "anna"), join(&lounge, "binh"), join(&lounge, "chi"));
    let return_from_journal = || {
        for (channel, entry) in world.chat.lock().unwrap().iter() {
            lounge.apply_chat(&"show".into(), channel, entry.clone());
        }
    };
    let blocks_anna = Moderation {
        revision: 1,
        muted_until: 0,
        blocked_guest_ids: HashSet::from(["anna".into()]),
    };
    lounge.apply_moderation(&"chi".into(), Some(blocks_anna));

    assert!(anna.handle(say(ChatScope::Area, "Bài này hay quá")).is_none());
    return_from_journal();
    return_from_journal(); // Kafka may repeat itself
    let seen = collect(&mut binh, Duration::from_millis(100)).await;
    assert_eq!(seen.matches("Bài này hay quá").count(), 1);
    assert!(!collect(&mut chi, Duration::from_millis(100))
        .await
        .contains("Bài này"));
    assert!(lounge
        .join(admission("dung"))
        .is_ok_and(|(_, welcome)| std::str::from_utf8(&welcome).unwrap().contains("Bài này")));

    let rejected = |session: &mut Session, scope, text: &str| {
        session
            .handle(say(scope, text))
            .map(|frame| String::from_utf8(frame.to_vec()).unwrap())
            .unwrap_or_default()
    };
    assert!(rejected(&mut anna, ChatScope::Area, "Nữa đi").contains("TooFast"));
    assert!(rejected(&mut anna, ChatScope::Table, "Bàn mình ơi").contains("NoTable"));
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert!(rejected(&mut anna, ChatScope::Area, "xem abc.com").contains("ContainsLink"));

    let muted = Moderation {
        revision: 1,
        muted_until: Milliseconds::MAX,
        blocked_guest_ids: HashSet::new(),
    };
    lounge.apply_moderation(&"anna".into(), Some(muted));
    expect(&mut binh, "ChatRemoved").await;
    assert!(rejected(&mut anna, ChatScope::Area, "Xin lỗi").contains("Muted"));
    let mut silent = lounge
        .join(Admission {
            can_chat: false,
            ..admission("em")
        })
        .unwrap()
        .0;
    assert!(rejected(&mut silent, ChatScope::Area, "Chào").contains("NotAllowed"));
}

#[tokio::test(start_paused = true)]
async fn a_guest_who_drifted_is_told_where_to_be() {
    let world = Arc::<World>::default();
    let started = Instant::now();
    let lounge = instance("one", &world, started);
    let mut session = join(&lounge, "guest");
    expect(&mut session, "order: [1, 0, 0]").await;
    tokio::time::sleep(Duration::from_secs(20)).await;
    let now = FakeClock(started).now();
    let report = PlaybackReport {
        segment_id: "song-0".into(),
        position: 12_000,
        measured_at: now,
        player_state: PlayerState::Playing,
        is_following_show: true,
    };
    let answer = session
        .handle(ClientCommand::Playback(report))
        .expect("eight seconds is too far");
    let expected = format!("position: {}, at_server_time: {now}", now - STARTS_AT);
    assert!(
        std::str::from_utf8(&answer).unwrap().contains(&expected),
        "{answer:?}"
    );
}

#[tokio::test(start_paused = true)]
async fn a_guest_who_stops_reading_is_dropped_without_slowing_the_others() {
    let world = Arc::<World>::default();
    let lounge = instance("one", &world, Instant::now());
    let (mut stuck, mut fast) = (join(&lounge, "stuck"), join(&lounge, "fast"));
    for revision in 1..=40 {
        lounge.apply_table(
            &"show".into(),
            &"table".into(),
            Some(table(revision, &["stuck", "fast"])),
        );
        expect(&mut fast, &format!("revision: {revision},")).await;
    }
    assert_eq!(stuck.next_frame().await, None);
    assert!(lounge.statistics.slow_guests_dropped.value() > 0);
}

#[tokio::test(start_paused = true)]
async fn guests_leave_a_draining_instance_one_after_another() {
    let world = Arc::<World>::default();
    let lounge = instance("one", &world, Instant::now());
    let mut sessions: Vec<_> = (0..100)
        .map(|index| join(&lounge, &format!("guest-{index}")))
        .collect();
    lounge.ask_to_reconnect(Duration::from_secs(10));
    let mut delays = HashSet::new();
    for session in &mut sessions {
        delays.insert(expect(session, "ReconnectSoon").await);
    }
    assert_eq!(delays.len(), 100);
}

/// Real threads, real time: guests come, act and go while the show changes.
#[tokio::test(flavor = "multi_thread", worker_threads = 8)]
async fn nothing_is_left_behind_after_thousands_of_visits() {
    let world = Arc::<World>::default();
    let lounge = instance("one", &world, Instant::now() - Duration::from_secs(15));
    let visits = (0..4_000).map(|index| {
        let lounge = lounge.clone();
        tokio::spawn(async move {
            let mut session = join(&lounge, &format!("guest-{}", index % 1_500));
            session.handle(act("light", Some(true)));
            session.handle(act("clap", None));
            tokio::time::sleep(Duration::from_millis(index % 40)).await;
            let _ = timeout(Duration::from_millis(5), session.next_frame()).await;
        })
    });
    let visits: Vec<_> = visits.collect();
    for revision in 2..200 {
        lounge.apply_show(&"show".into(), Some(show(revision, 2 + revision % 3)));
        lounge.apply_table(
            &"show".into(),
            &"table".into(),
            Some(table(revision, &["guest-1", "guest-2"])),
        );
        tokio::task::yield_now().await;
    }
    for visit in visits {
        visit.await.unwrap();
    }
    assert_eq!(lounge.statistics.connections.value(), 0);

    let (mut session, welcome) = lounge.join(admission("newcomer")).unwrap();
    let is_current = std::str::from_utf8(&welcome).unwrap().contains("order: [199");
    if !is_current {
        expect(&mut session, "order: [199").await;
    }
    // Two people, one light: any light left on by a visitor would show.
    world.online.lock().unwrap().clear(); // visitors count as present for a while
    let mut watcher = join(&lounge, "watcher");
    expect(&mut watcher, "audience_count: Some(2)").await;
    session.handle(act("light", Some(true)));
    let pulse = expect(&mut watcher, "light").await;
    assert!(pulse.contains("share: Some(0.5)"), "a light was left on: {pulse}");
}

#[tokio::test(start_paused = true)]
async fn the_room_is_remembered_only_while_the_show_runs() {
    let world = Arc::<World>::default();
    let started = Instant::now();
    let (one, two) = (instance("one", &world, started), instance("two", &world, started));
    let (mut anna, mut binh) = (join(&one, "anna"), join(&two, "binh"));
    expect(&mut anna, "order: [1, 0, 0]").await;
    expect(&mut binh, "audience_count: Some(2)").await;
    anna.handle(act("light", Some(true)));
    collect(&mut binh, Duration::from_secs(5)).await;
    let moments = std::mem::take(&mut *world.moments.lock().unwrap());
    let share = |pulse: &Pulse| pulse.levels.first().and_then(|(_, level)| level.share);
    assert!(moments
        .iter()
        .all(|(at, _, pulse)| at % 2_000 == 0 && *at >= STARTS_AT && share(pulse) == Some(0.5)));
    let first = moments[0].0;
    let said = moments.iter().filter(|(at, ..)| *at == first).count();
    assert_eq!(said, 2, "each instance tells it, in case the other one is lost");

    anna.handle(act("light", Some(false)));
    collect(&mut binh, Duration::from_secs(3)).await;
    world.moments.lock().unwrap().clear();
    collect(&mut binh, Duration::from_secs(11)).await;
    let quiet = std::mem::take(&mut *world.moments.lock().unwrap());
    assert!(!quiet.is_empty(), "somebody listens, even when nobody moves");
    for (at, performance_id, pulse) in quiet {
        assert_eq!((at % 10_000, pulse.audience_count), (0, Some(2)));
        assert!(performance_id.is_some_and(|id| id.starts_with("performance-")));
        assert!(pulse.levels.is_empty());
    }

    expect(&mut binh, "Finished").await;
    anna.handle(act("light", Some(true)));
    collect(&mut binh, Duration::from_secs(10)).await;
    let ends_at = STARTS_AT + 2 * SONG;
    assert!(world.moments.lock().unwrap().iter().all(|(at, ..)| *at < ends_at));
}
