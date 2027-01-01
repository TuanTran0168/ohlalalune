//! The tasks of one room. The one that sends cues does nothing else, so slow
//! applause or a missing Redis can never delay the show.

use std::sync::Arc;
use std::time::Duration;

use realtime_domain::timeline::Cue;
use realtime_domain::Milliseconds;
use tokio::sync::watch;
use tokio::time::Instant;

use crate::events::ServerEvent;
use crate::lounge::{Lounge, ShowState};
use crate::pulse;
use crate::room::{CueFrame, Room};

/// The clock is read again at least this often, in case it was adjusted.
const LONGEST_SLEEP: Milliseconds = 30_000;
const CLOSE_EMPTY_ROOM_AFTER: Duration = Duration::from_secs(60);
const GUESTS_PER_ATTENDANCE: usize = 500;
const COUNT_AUDIENCE_EVERY: Duration = Duration::from_secs(2);
const REFRESH_PRESENCE_EVERY: u32 = 5; // counts, that is ten seconds
const PRESENCE_LASTS: Milliseconds = 30_000;
/// Simulated guests among themselves need no fresh number, and seldom leave.
const LOOK_AFTER_COMPANIONS_EVERY: u32 = 15; // counts, that is thirty seconds
const COMPANIONS_LAST: Milliseconds = 90_000;

pub(crate) fn spawn(lounge: &Arc<Lounge>, room: &Arc<Room>, state: watch::Receiver<Option<Arc<ShowState>>>) {
    let (pulse_lounge, pulse_room, pulse_state) = (lounge.clone(), room.clone(), state.clone());
    tokio::spawn(async move {
        let closing = pulse_room.closing.clone();
        closing
            .run_until_cancelled(pulse::exchange(&pulse_lounge, &pulse_room, pulse_state))
            .await;
    });
    let (stage_lounge, stage_room) = (lounge.clone(), room.clone());
    tokio::spawn(async move { conduct(&stage_lounge, &stage_room, state).await });
    let (presence_lounge, presence_room) = (lounge.clone(), room.clone());
    tokio::spawn(async move {
        let closing = presence_room.closing.clone();
        closing
            .run_until_cancelled(keep_presence(&presence_lounge, &presence_room))
            .await;
    });
}

async fn conduct(lounge: &Arc<Lounge>, room: &Arc<Room>, mut state: watch::Receiver<Option<Arc<ShowState>>>) {
    let services = &lounge.services;
    let mut empty_since = None;
    loop {
        let Some(show) = state.borrow_and_update().clone() else {
            room.closing.cancel(); // the show was retired
            return;
        };
        let now = services.clock.now();
        let previous = room.latest();
        if show.content != previous.content {
            let content = show.content.clone();
            let content_frame = services
                .encoder
                .encode(&ServerEvent::StageContent(content.clone()), now);
            room.broadcast(
                |latest| (latest.content, latest.content_frame) = (content, content_frame),
                |shard, latest| {
                    shard.content.send_replace(latest.content_frame.clone());
                },
            );
        }
        let cue = show.timeline.resolve(now);
        if cue != previous.cue.cue {
            switch_song(lounge, room, &previous.cue.cue, &cue, now);
            let frame = services
                .encoder
                .encode(&ServerEvent::StageCue(Box::new(cue.clone())), now);
            let cue_frame = Arc::new(CueFrame {
                cue: cue.clone(),
                frame,
            });
            room.broadcast(
                |latest| latest.cue = cue_frame,
                |shard, latest| {
                    shard.cue.send_replace(latest.cue.clone());
                },
            );
        }

        if room.is_empty() {
            let since = *empty_since.get_or_insert_with(Instant::now);
            if since.elapsed() >= CLOSE_EMPTY_ROOM_AFTER && lounge.close_if_empty(room) {
                return;
            }
        } else {
            empty_since = None;
        }
        let until_next = cue
            .current
            .ends_at
            .map_or(LONGEST_SLEEP, |ends_at| (ends_at - now).clamp(1, LONGEST_SLEEP));
        tokio::select! {
            changed = state.changed() => if changed.is_err() { return },
            () = tokio::time::sleep(to_duration(until_next)) => {}
            () = room.closing.cancelled() => return,
        }
    }
}

/// Writes down who heard the song that `previous` was playing.
fn switch_song(lounge: &Lounge, room: &Room, previous: &Cue, next: &Cue, now: Milliseconds) {
    let song = &previous.current;
    // A room that goes round and round plays a segment again under the same name.
    if next.current.segment_id == song.segment_id && next.current.starts_at == song.starts_at {
        return; // the same song goes on under a new revision
    }
    let guests = room.switch_song(next.current.song_started_at(), now);
    let Some(performance_id) = &song.performance_id else {
        return;
    };
    for batch in guests.chunks(GUESTS_PER_ATTENDANCE) {
        let journal = &lounge.services.journal;
        if journal
            .record_attendance(&room.show_id, &song.segment_id, performance_id, batch)
            .is_err()
        {
            tracing::warn!(show_id = %room.show_id, guests = batch.len(), "attendance was lost");
        }
    }
}

async fn keep_presence(lounge: &Arc<Lounge>, room: &Arc<Room>) {
    let services = &lounge.services;
    let mut ticker = tokio::time::interval(COUNT_AUDIENCE_EVERY);
    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let mut announced = 0;
    let mut round = 0_u32;
    loop {
        ticker.tick().await;
        let now = services.clock.now();
        let guests = room.local_guests();
        let is_among_companions =
            !room.has_people() && room.audience().is_some_and(|known| known.people() == 0);
        let (refresh_every, count_every, lasts) = if is_among_companions {
            (
                LOOK_AFTER_COMPANIONS_EVERY,
                LOOK_AFTER_COMPANIONS_EVERY,
                COMPANIONS_LAST,
            )
        } else {
            (REFRESH_PRESENCE_EVERY, 1, PRESENCE_LASTS)
        };
        if round.is_multiple_of(refresh_every) || guests > announced {
            announced = guests;
            let _ = services
                .presence
                .refresh(&room.show_id, room.attendees(), now, now + lasts)
                .await;
        } else {
            announced = announced.min(guests);
        }
        if round.is_multiple_of(count_every) {
            room.set_audience(services.presence.count(&room.show_id, now).await.ok());
        }
        round = round.wrapping_add(1);
    }
}

pub(crate) fn to_duration(milliseconds: Milliseconds) -> Duration {
    Duration::from_millis(u64::try_from(milliseconds).unwrap_or(0))
}
