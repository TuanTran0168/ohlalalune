//! One show on this instance: its guests, split into shards, and the tasks that
//! keep them in time.

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicI64, AtomicU32, AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, RwLock};

use realtime_domain::attendance::AttendanceTracker;
use realtime_domain::gestures::Tally;
use realtime_domain::timeline::Cue;
use realtime_domain::{Identifier, Milliseconds};
use tokio::sync::{mpsc, watch};
use tokio_util::sync::CancellationToken;

use crate::events::{Frame, Pulse, ShowContent, TableGesture};
use crate::ports::{Admission, Attendee, Audience};
use crate::statistics::Statistics;

/// Guests per shard. Each shard has its own counters and channels, so guests of
/// one crowded show do not all fight over the same memory.
const SHARD_CAPACITY: usize = 1_000;
const PRIVATE_QUEUE: usize = 32;
const CONNECTIONS_PER_GUEST: usize = 5;
const PENDING_TABLE_GESTURES: usize = 200;

pub(crate) struct CueFrame {
    pub cue: Cue,
    pub frame: Frame,
}

/// What a guest who arrives now has to be told.
#[derive(Clone)]
pub(crate) struct Latest {
    pub cue: Arc<CueFrame>,
    pub content: ShowContent,
    pub content_frame: Frame,
    pub pulse: Pulse,
    pub pulse_frame: Frame,
}

#[derive(Default)]
struct GestureCounter {
    count: AtomicU32,
    /// A guest may switch a light on here and off again from another shard, so
    /// only the sum over all shards means something.
    active: AtomicI64,
}

impl GestureCounter {
    fn many(count: usize) -> Box<[Self]> {
        (0..count).map(|_| Self::default()).collect()
    }
}

pub(crate) struct Shard {
    guests: AtomicUsize,
    people: Box<[GestureCounter]>,
    companions: Box<[GestureCounter]>,
    pub cue: watch::Sender<Arc<CueFrame>>,
    pub content: watch::Sender<Frame>,
    pub pulse: watch::Sender<Frame>,
}

impl Shard {
    fn new(latest: &Latest, gesture_count: usize) -> Self {
        Self {
            guests: AtomicUsize::new(0),
            people: GestureCounter::many(gesture_count),
            companions: GestureCounter::many(gesture_count),
            cue: watch::Sender::new(latest.cue.clone()),
            content: watch::Sender::new(latest.content_frame.clone()),
            pulse: watch::Sender::new(latest.pulse_frame.clone()),
        }
    }

    fn counters(&self, are_companions: bool) -> &[GestureCounter] {
        if are_companions {
            &self.companions
        } else {
            &self.people
        }
    }

    pub fn count_gesture(&self, index: usize, is_companion: bool) {
        self.counters(is_companion)[index].count.fetch_add(1, Relaxed);
    }

    pub fn set_active(&self, index: usize, is_active: bool, is_companion: bool) {
        let active = &self.counters(is_companion)[index].active;
        if is_active {
            active.fetch_add(1, Relaxed);
        } else {
            active.fetch_sub(1, Relaxed);
        }
    }
}

/// One connection of one guest, as the rest of the room sees it.
pub(crate) struct Member {
    pub guest_id: Identifier,
    pub display_name: Identifier,
    pub is_companion: bool,
    /// The area to return to when the guest has no table.
    own_area_id: Identifier,
    sender: mpsc::Sender<Frame>,
    pub closing: CancellationToken,
    statistics: Arc<Statistics>,
}

impl Member {
    /// For messages a guest can live without.
    pub fn offer(&self, frame: &Frame) {
        let _ = self.sender.try_send(frame.clone());
    }

    /// For messages that must arrive. A guest whose queue is full is
    /// disconnected; the browser reconnects and is told everything again.
    pub fn deliver(&self, frame: &Frame) {
        if let Err(mpsc::error::TrySendError::Full(_)) = self.sender.try_send(frame.clone()) {
            self.statistics.slow_guests_dropped.increase();
            self.closing.cancel();
        }
    }
}

struct Presence {
    joined_at: Milliseconds,
    is_companion: bool,
    area_id: Identifier,
    members: Vec<Arc<Member>>,
}

/// Who is here and who heard the song. Both are behind one lock, so that nobody
/// who leaves while the songs change is counted twice or for the wrong one. Held only for lookups and short copies, never across an await.
#[derive(Default)]
struct Attendees {
    by_guest: HashMap<Identifier, Presence>,
    by_area: HashMap<Identifier, HashSet<Identifier>>,
    attendance: AttendanceTracker,
}

pub(crate) struct Room {
    pub show_id: Identifier,
    pub closing: CancellationToken,
    /// Raised before the room is shared, so an empty room can be closed safely.
    connections: AtomicUsize,
    shards: RwLock<Vec<Arc<Shard>>>,
    latest: Mutex<Latest>,
    attendees: Mutex<Attendees>,
    pending_table_gestures: Mutex<Vec<TableGesture>>,
    /// Unknown when nobody can tell.
    audience: Mutex<Option<Audience>>,
    gesture_count: usize,
}

pub(crate) struct TooManyConnections;

/// What a connection holds while it is in the room.
pub(crate) struct Place {
    pub member: Arc<Member>,
    pub shard: Arc<Shard>,
    pub private: mpsc::Receiver<Frame>,
}

impl Room {
    pub fn new(
        show_id: Identifier,
        latest: Latest,
        attendance: AttendanceTracker,
        gesture_count: usize,
    ) -> Self {
        let attendees = Attendees {
            attendance,
            ..Attendees::default()
        };
        Self {
            show_id,
            closing: CancellationToken::new(),
            connections: AtomicUsize::new(0),
            shards: RwLock::default(),
            latest: Mutex::new(latest),
            attendees: Mutex::new(attendees),
            pending_table_gestures: Mutex::default(),
            audience: Mutex::default(),
            gesture_count,
        }
    }

    pub fn reserve(&self) {
        self.connections.fetch_add(1, Relaxed);
    }

    pub fn release(&self) {
        self.connections.fetch_sub(1, Relaxed);
    }

    pub fn is_empty(&self) -> bool {
        self.connections.load(Relaxed) == 0
    }

    /// Seats a connection in a shard and in the list of attendees.
    pub fn enter(
        &self,
        admission: &Admission,
        area_id: Identifier,
        now: Milliseconds,
        statistics: Arc<Statistics>,
    ) -> Result<Place, TooManyConnections> {
        let (sender, receiver) = mpsc::channel(PRIVATE_QUEUE);
        let member = Arc::new(Member {
            guest_id: admission.guest_id.clone(),
            display_name: admission.display_name.clone(),
            is_companion: admission.is_companion,
            own_area_id: admission.area_id.clone(),
            sender,
            closing: self.closing.child_token(),
            statistics,
        });
        {
            let mut attendees = lock(&self.attendees);
            let Attendees {
                by_guest, by_area, ..
            } = &mut *attendees;
            let presence = by_guest.entry(member.guest_id.clone()).or_insert_with(|| {
                by_area
                    .entry(area_id.clone())
                    .or_default()
                    .insert(member.guest_id.clone());
                Presence {
                    joined_at: now,
                    is_companion: member.is_companion,
                    area_id,
                    members: Vec::with_capacity(1),
                }
            });
            if presence.members.len() >= CONNECTIONS_PER_GUEST {
                return Err(TooManyConnections);
            }
            presence.members.push(member.clone());
        }
        Ok(Place {
            member,
            shard: self.shard_with_space(),
            private: receiver,
        })
    }

    pub fn leave(&self, member: &Arc<Member>, shard: &Shard, now: Milliseconds) {
        shard.guests.fetch_sub(1, Relaxed);
        let mut attendees = lock(&self.attendees);
        let Attendees {
            by_guest,
            by_area,
            attendance,
        } = &mut *attendees;
        let Some(presence) = by_guest.get_mut(&member.guest_id) else {
            return;
        };
        presence.members.retain(|other| !Arc::ptr_eq(other, member));
        if !presence.members.is_empty() {
            return;
        }
        if !presence.is_companion {
            attendance.add_stay(&member.guest_id, presence.joined_at, now);
        }
        if let Some(area) = by_area.get_mut(&presence.area_id) {
            area.remove(&member.guest_id);
            if area.is_empty() {
                by_area.remove(&presence.area_id);
            }
        }
        by_guest.remove(&member.guest_id);
    }

    /// The guests who heard at least half of the song that just ended.
    pub fn switch_song(&self, next_started_at: Option<Milliseconds>, now: Milliseconds) -> Vec<Identifier> {
        let mut attendees = lock(&self.attendees);
        let Attendees {
            by_guest, attendance, ..
        } = &mut *attendees;
        for (guest_id, presence) in by_guest.iter().filter(|(_, presence)| !presence.is_companion) {
            attendance.add_stay(guest_id, presence.joined_at, now);
        }
        attendance.switch_song(next_started_at, now)
    }

    fn shard_with_space(&self) -> Arc<Shard> {
        let claim = |shard: &Arc<Shard>| {
            let is_claimed = shard.guests.fetch_add(1, Relaxed) < SHARD_CAPACITY;
            if !is_claimed {
                shard.guests.fetch_sub(1, Relaxed);
            }
            is_claimed
        };
        if let Some(shard) = self
            .shards
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .iter()
            .find(|shard| claim(shard))
        {
            return shard.clone();
        }
        let mut shards = self.shards.write().unwrap_or_else(PoisonError::into_inner);
        if let Some(shard) = shards.iter().find(|shard| claim(shard)) {
            return shard.clone();
        }
        // The write lock keeps `broadcast` away, so the new shard cannot miss
        // a change between reading the latest state and joining the list.
        let shard = Arc::new(Shard::new(&lock(&self.latest), self.gesture_count));
        claim(&shard);
        shards.push(shard.clone());
        shard
    }

    pub fn latest(&self) -> Latest {
        lock(&self.latest).clone()
    }

    pub fn broadcast(&self, update: impl FnOnce(&mut Latest), send: impl Fn(&Shard, &Latest)) {
        let shards = self.shards.read().unwrap_or_else(PoisonError::into_inner);
        let latest = {
            let mut latest = lock(&self.latest);
            update(&mut latest);
            latest.clone()
        };
        shards.iter().for_each(|shard| send(shard, &latest));
    }

    /// Adds up what people, or simulated guests, did in all shards and starts
    /// counting again.
    pub fn take_tallies(&self, of_companions: bool) -> Vec<Tally> {
        let shards = self.shards.read().unwrap_or_else(PoisonError::into_inner);
        let tally = |index: usize| {
            let counters = || shards.iter().map(|shard| &shard.counters(of_companions)[index]);
            let active: i64 = counters().map(|counter| counter.active.load(Relaxed)).sum();
            Tally {
                count: counters().map(|counter| counter.count.swap(0, Relaxed)).sum(),
                // Below zero only while a light is being switched off elsewhere.
                active_guests: u32::try_from(active).unwrap_or(0),
            }
        };
        (0..self.gesture_count).map(tally).collect()
    }

    pub fn queue_table_gesture(&self, gesture: TableGesture) {
        let mut pending = lock(&self.pending_table_gestures);
        if pending.len() < PENDING_TABLE_GESTURES {
            pending.push(gesture);
        }
    }

    pub fn take_table_gestures(&self) -> Vec<TableGesture> {
        std::mem::take(&mut lock(&self.pending_table_gestures))
    }

    pub fn members_of(&self, guest_id: &str) -> Vec<Arc<Member>> {
        lock(&self.attendees)
            .by_guest
            .get(guest_id)
            .map_or_else(Vec::new, |presence| presence.members.clone())
    }

    pub fn members_in_area(&self, area_id: &str) -> Vec<Arc<Member>> {
        let attendees = lock(&self.attendees);
        let guests = attendees.by_area.get(area_id).into_iter().flatten();
        guests
            .filter_map(|guest_id| attendees.by_guest.get(guest_id))
            .flat_map(|presence| presence.members.clone())
            .collect()
    }

    pub fn all_members(&self) -> Vec<Arc<Member>> {
        lock(&self.attendees)
            .by_guest
            .values()
            .flat_map(|presence| presence.members.clone())
            .collect()
    }

    /// Whether anybody here is a person, and not simulated.
    pub fn has_people(&self) -> bool {
        lock(&self.attendees)
            .by_guest
            .values()
            .any(|presence| !presence.is_companion)
    }

    pub fn attendees(&self) -> Vec<Attendee> {
        let attendees = lock(&self.attendees);
        attendees
            .by_guest
            .iter()
            .map(|(guest_id, presence)| Attendee {
                area_id: presence.area_id.clone(),
                guest_id: guest_id.clone(),
                is_companion: presence.is_companion,
            })
            .collect()
    }

    pub fn area_of(&self, guest_id: &str) -> Option<Identifier> {
        lock(&self.attendees)
            .by_guest
            .get(guest_id)
            .map(|presence| presence.area_id.clone())
    }

    /// Moves a guest to the area of their table, or back to their own.
    pub fn move_to_area(&self, guest_id: &Identifier, table_area_id: Option<Identifier>) {
        let mut attendees = lock(&self.attendees);
        let Attendees {
            by_guest, by_area, ..
        } = &mut *attendees;
        let Some(presence) = by_guest.get_mut(guest_id) else {
            return;
        };
        let own_area = || presence.members.first().map(|member| member.own_area_id.clone());
        let Some(area_id) = table_area_id
            .or_else(own_area)
            .filter(|area_id| *area_id != presence.area_id)
        else {
            return;
        };
        if let Some(area) = by_area.get_mut(&presence.area_id) {
            area.remove(guest_id);
        }
        by_area
            .entry(area_id.clone())
            .or_default()
            .insert(guest_id.clone());
        presence.area_id = area_id;
    }

    pub fn set_audience(&self, audience: Option<Audience>) {
        *lock(&self.audience) = audience;
    }

    pub fn audience(&self) -> Option<Audience> {
        *lock(&self.audience)
    }

    pub fn local_guests(&self) -> u64 {
        lock(&self.attendees).by_guest.len() as u64
    }
}

/// Every value behind these locks stays valid when a task panics halfway.
pub(crate) fn lock<Value>(mutex: &Mutex<Value>) -> MutexGuard<'_, Value> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}
