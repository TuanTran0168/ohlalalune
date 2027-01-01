//! Everything one instance knows, and the only way in for the adapters.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use dashmap::DashMap;
use realtime_domain::attendance::AttendanceTracker;
use realtime_domain::chat::ModerationChain;
use realtime_domain::gestures::GestureDefinition;
use realtime_domain::playback::CorrectionPolicy;
use realtime_domain::room::{Moderation, Seating, Table};
use realtime_domain::timeline::{Cue, ShowMode, Timeline};
use realtime_domain::{Identifier, Milliseconds};
use tokio::sync::watch;
use tokio::time::Instant;

use crate::activity::Activities;
use crate::chat::ChatChannels;
use crate::events::{Frame, Pulse, ServerEvent, ShowContent, Welcome};
use crate::load::LoadMonitor;
use crate::ports::{
    Admission, ChatArchive, Clock, Encoder, IdentifierGenerator, InstanceReporter, Journal, Presence,
    PulseTopology,
};
use crate::room::{lock, CueFrame, Latest, Room};
use crate::session::Session;
use crate::stage;
use crate::statistics::{InstanceStatus, Statistics, StatusWindow};

/// Everything the application was given at start-up.
pub struct Services {
    pub instance_id: Identifier,
    pub clock: Arc<dyn Clock>,
    pub identifiers: Arc<dyn IdentifierGenerator>,
    pub encoder: Arc<dyn Encoder>,
    pub pulse: Arc<dyn PulseTopology>,
    pub presence: Arc<dyn Presence>,
    pub journal: Arc<dyn Journal>,
    pub archive: Arc<dyn ChatArchive>,
    pub reporter: Arc<dyn InstanceReporter>,
    pub gestures: Vec<GestureDefinition>,
    pub moderation: ModerationChain,
    pub corrections: CorrectionPolicy,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ShowState {
    pub timeline: Timeline,
    pub content: ShowContent,
}

/// What is known about a show, whether or not anybody here is watching it.
pub(crate) struct Show {
    state: watch::Sender<Option<Arc<ShowState>>>,
    pub seating: Mutex<Seating>,
    pub chat: Mutex<ChatChannels>,
    pub activities: Activities,
}

impl Default for Show {
    fn default() -> Self {
        Self {
            state: watch::Sender::new(None),
            seating: Mutex::default(),
            chat: Mutex::default(),
            activities: Activities::default(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum JoinError {
    #[error("the show does not exist")]
    ShowNotFound,
    #[error("too many connections")]
    TooManyConnections,
}

pub struct Lounge {
    pub(crate) services: Services,
    pub statistics: Arc<Statistics>,
    pub load: LoadMonitor,
    pub(crate) shows: DashMap<Identifier, Arc<Show>>,
    rooms: DashMap<Identifier, Arc<Room>>,
    pub(crate) moderation: DashMap<Identifier, Arc<Moderation>>,
}

const FORGET_EVERY: Duration = Duration::from_secs(60);
const LOOK_AT_STATUS_EVERY: Duration = Duration::from_secs(5);
/// An instance where nothing happens says so less often. The Director takes it
/// for gone after three times this long.
const REPEAT_STATUS_EVERY: Duration = Duration::from_secs(30);
const SHOW_ARRIVES_WITHIN: Duration = Duration::from_secs(5);
const LOOK_FOR_SHOW_EVERY: Duration = Duration::from_millis(100);

impl Lounge {
    pub fn new(services: Services, maximum_connections: u64) -> Arc<Self> {
        Arc::new(Self {
            services,
            statistics: Arc::default(),
            load: LoadMonitor::new(maximum_connections),
            shows: DashMap::new(),
            rooms: DashMap::new(),
            moderation: DashMap::new(),
        })
    }

    /// Runs the housekeeping of the instance until it is dropped.
    pub async fn run(self: &Arc<Self>) {
        tokio::join!(
            self.load.run(&self.statistics, &*self.services.clock),
            self.forget_the_past(),
            self.report_status()
        );
    }

    async fn forget_the_past(&self) {
        let mut ticker = tokio::time::interval(FORGET_EVERY);
        loop {
            ticker.tick().await;
            let now = self.services.clock.now();
            let shows: Vec<_> = self.shows.iter().map(|show| show.value().clone()).collect();
            for show in shows {
                lock(&show.chat).forget_quiet(now);
                show.activities.forget_absent(now);
            }
        }
    }

    async fn report_status(&self) {
        let mut window = StatusWindow::default();
        let mut ticker = tokio::time::interval(LOOK_AT_STATUS_EVERY);
        let mut reported: Option<(Instant, u64, u8)> = None;
        loop {
            ticker.tick().await;
            let now = self.services.clock.now();
            let (messages_per_second, drift_p95) = window.advance(&self.statistics, now);
            let (connections, load_level) = (self.statistics.connections.value(), self.load.level() as u8);
            if reported.is_some_and(|(at, before, level)| {
                (before, level) == (connections, load_level) && at.elapsed() < REPEAT_STATUS_EVERY
            }) {
                continue;
            }
            reported = Some((Instant::now(), connections, load_level));
            let status = InstanceStatus {
                instance_id: self.services.instance_id.clone(),
                connections,
                messages_per_second,
                drift_p95,
                load_level,
                reported_at: now,
            };
            self.services.reporter.report(status).await;
        }
    }

    pub(crate) fn show(&self, show_id: &Identifier) -> Arc<Show> {
        self.shows.entry(show_id.clone()).or_default().clone()
    }

    pub(crate) fn room(&self, show_id: &str) -> Option<Arc<Room>> {
        self.rooms.get(show_id).map(|room| room.value().clone())
    }

    /// `None` retires the show. Older revisions are ignored, because Kafka may
    /// deliver a message twice.
    pub fn apply_show(&self, show_id: &Identifier, state: Option<ShowState>) {
        let Some(state) = state else {
            if let Some((_, show)) = self.shows.remove(show_id) {
                show.state.send_replace(None);
            }
            return;
        };
        self.show(show_id).state.send_if_modified(|current| {
            let is_newer = current
                .as_ref()
                .is_none_or(|known| known.timeline.revision < state.timeline.revision);
            if is_newer {
                *current = Some(Arc::new(state));
            }
            is_newer
        });
    }

    pub fn apply_table(&self, show_id: &Identifier, table_id: &Identifier, table: Option<Table>) {
        // Tombstones may arrive after the show itself was retired.
        let known = self.shows.get(show_id).map(|show| show.value().clone());
        let Some(show) = known.or_else(|| table.is_some().then(|| self.show(show_id))) else {
            return;
        };
        let affected = {
            let mut seating = lock(&show.seating);
            match table {
                Some(table) => seating.apply(table),
                None => seating.remove(table_id),
            }
        };
        let Some(room) = self.room(show_id) else { return };
        for guest_id in affected {
            let table = lock(&show.seating).table_of(&guest_id);
            room.move_to_area(&guest_id, table.as_ref().map(|table| table.area_id.clone()));
            let members = room.members_of(&guest_id);
            if !members.is_empty() {
                let frame = self
                    .services
                    .encoder
                    .encode(&ServerEvent::Table(table), self.services.clock.now());
                members.iter().for_each(|member| member.deliver(&frame));
            }
        }
    }

    /// The Director signed the admission, so the show exists. If it is not here
    /// yet, this instance is behind the log and only has to catch up.
    pub async fn join_when_known(
        self: &Arc<Self>,
        admission: Admission,
    ) -> Result<(Session, Frame), JoinError> {
        let give_up_at = Instant::now() + SHOW_ARRIVES_WITHIN;
        loop {
            match self.join(admission.clone()) {
                Err(JoinError::ShowNotFound) if Instant::now() < give_up_at => {
                    tokio::time::sleep(LOOK_FOR_SHOW_EVERY).await;
                }
                outcome => return outcome,
            }
        }
    }

    /// Returns the session and the first thing to send to the guest.
    pub fn join(self: &Arc<Self>, admission: Admission) -> Result<(Session, Frame), JoinError> {
        let show = self
            .shows
            .get(&admission.show_id)
            .map(|show| show.value().clone())
            .ok_or(JoinError::ShowNotFound)?;
        let state = show.state.borrow().clone().ok_or(JoinError::ShowNotFound)?;
        let now = self.services.clock.now();
        let room = {
            // Counting happens while the entry is held, so `close_if_empty`
            // cannot close a room somebody is entering.
            let room = self.rooms.entry(admission.show_id.clone()).or_insert_with(|| {
                let room = Arc::new(self.new_room(&admission.show_id, &state, now));
                stage::spawn(self, &room, show.state.subscribe());
                room
            });
            room.reserve();
            room.value().clone()
        };

        let table = lock(&show.seating).table_of(&admission.guest_id);
        let area_id = table
            .as_ref()
            .map_or_else(|| admission.area_id.clone(), |table| table.area_id.clone());
        let Ok(place) = room.enter(&admission, area_id.clone(), now, self.statistics.clone()) else {
            room.release();
            return Err(JoinError::TooManyConnections);
        };
        let session = Session::new(
            self.clone(),
            show.clone(),
            room.clone(),
            place,
            admission.can_chat,
            now,
        );
        // Read after the session subscribed: whatever changes from here on is
        // delivered to it as well.
        let latest = room.latest();
        let table = lock(&show.seating).table_of(&admission.guest_id);
        let mut recent_chat: Vec<_> = {
            let chat = lock(&show.chat);
            let own_table = table.iter().flat_map(|table| chat.recent(&table.id, now));
            chat.recent(&area_id, now).chain(own_table).cloned().collect()
        };
        recent_chat.retain(|entry| !self.has_blocked(&admission.guest_id, &entry.guest_id));
        recent_chat.sort_by_key(|entry| entry.sent_at);
        let welcome = ServerEvent::Welcome(Box::new(Welcome {
            guest_id: admission.guest_id,
            display_name: admission.display_name,
            area_id,
            cue: latest.cue.cue.clone(),
            content: show.state.borrow().as_ref().unwrap_or(&state).content.clone(),
            table,
            pulse: latest.pulse,
            recent_chat,
            can_chat: admission.can_chat,
            report_interval: self.load.level().report_interval(),
        }));
        Ok((session, self.services.encoder.encode(&welcome, now)))
    }

    fn new_room(&self, show_id: &Identifier, state: &ShowState, now: Milliseconds) -> Room {
        let encoder = &self.services.encoder;
        let cue: Cue = state.timeline.resolve(now);
        let pulse = Pulse::default();
        let latest = Latest {
            content: state.content.clone(),
            content_frame: encoder.encode(&ServerEvent::StageContent(state.content.clone()), now),
            pulse_frame: encoder.encode(&ServerEvent::Pulse(pulse.clone()), now),
            pulse,
            cue: Arc::new(CueFrame {
                frame: encoder.encode(&ServerEvent::StageCue(Box::new(cue.clone())), now),
                cue,
            }),
        };
        // An always-open room has no evening to remember, and no ticket stubs.
        let attendance = match state.timeline.mode {
            ShowMode::Once => AttendanceTracker::new(latest.cue.cue.current.song_started_at()),
            ShowMode::Loop => AttendanceTracker::default(),
        };
        Room::new(show_id.clone(), latest, attendance, self.services.gestures.len())
    }

    pub(crate) fn close_if_empty(&self, room: &Arc<Room>) -> bool {
        let is_closed = self
            .rooms
            .remove_if(&room.show_id, |_, current| {
                Arc::ptr_eq(current, room) && room.is_empty()
            })
            .is_some();
        if is_closed {
            room.closing.cancel();
        }
        is_closed
    }

    pub(crate) fn forget_room(&self, room: &Arc<Room>) {
        self.rooms
            .remove_if(&room.show_id, |_, current| Arc::ptr_eq(current, room));
    }

    /// Asks every guest to move to another instance, spread evenly over
    /// `within`, so that they do not all knock on the next door together.
    pub fn ask_to_reconnect(&self, within: Duration) {
        let rooms: Vec<_> = self.rooms.iter().map(|room| room.value().clone()).collect();
        let members: Vec<_> = rooms.iter().flat_map(|room| room.all_members()).collect();
        let now = self.services.clock.now();
        for (index, member) in members.iter().enumerate() {
            let after =
                within.as_millis() as Milliseconds * index as Milliseconds / members.len() as Milliseconds;
            member.deliver(
                &self
                    .services
                    .encoder
                    .encode(&ServerEvent::ReconnectSoon { after }, now),
            );
        }
    }
}
