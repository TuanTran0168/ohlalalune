//! The tasks of one room. The one that sends cues does nothing else, so slow
//! applause or a missing Redis can never delay the show.

use std::sync::Arc;
use std::time::Duration;

use realtime_domain::gestures::{PulseAggregator, Tally};
use realtime_domain::timeline::{Cue, SegmentKind, ShowMode};
use realtime_domain::Milliseconds;
use tokio::sync::watch;
use tokio::time::Instant;

use crate::events::{Pulse, ServerEvent};
use crate::lounge::{Lounge, ShowState};
use crate::ports::Contribution;
use crate::room::{CueFrame, Room};

/// The clock is read again at least this often, in case it was adjusted.
const LONGEST_SLEEP: Milliseconds = 30_000;
const CLOSE_EMPTY_ROOM_AFTER: Duration = Duration::from_secs(60);
const GUESTS_PER_ATTENDANCE: usize = 500;
/// Shares are repeated, because other instances forget them after two seconds.
const REPEAT_SHARES_EVERY: Milliseconds = 1_000;
const COUNT_AUDIENCE_EVERY: Duration = Duration::from_secs(2);
const REFRESH_PRESENCE_EVERY: u32 = 5; // counts, that is ten seconds
const PRESENCE_LASTS: Milliseconds = 30_000;

pub(crate) fn spawn(lounge: &Arc<Lounge>, room: &Arc<Room>, state: watch::Receiver<Option<Arc<ShowState>>>) {
    let (stage_lounge, stage_room) = (lounge.clone(), room.clone());
    tokio::spawn(async move { conduct(&stage_lounge, &stage_room, state).await });
    let (pulse_lounge, pulse_room) = (lounge.clone(), room.clone());
    tokio::spawn(async move {
        let closing = pulse_room.closing.clone();
        closing
            .run_until_cancelled(send_pulse(&pulse_lounge, &pulse_room))
            .await;
    });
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
            if show.timeline.mode == ShowMode::Once {
                record_attendance(lounge, room, &previous.cue.cue, &cue, now);
            }
            let frame = services.encoder.encode(&ServerEvent::StageCue(cue.clone()), now);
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

fn record_attendance(lounge: &Lounge, room: &Room, previous: &Cue, next: &Cue, now: Milliseconds) {
    let song = &previous.current;
    let Some(performance_id) = song
        .performance_id
        .as_ref()
        .filter(|_| song.kind == SegmentKind::Song)
    else {
        return;
    };
    if next.current.segment_id == song.segment_id {
        return; // the same song goes on under a new revision
    }
    let guests = room.conclude_song(song.starts_at, now);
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

async fn send_pulse(lounge: &Arc<Lounge>, room: &Arc<Room>) {
    let services = &lounge.services;
    let mut others = services.pulse.join(&room.show_id);
    let mut is_connected = true;
    let mut aggregator = PulseAggregator::new(&services.gestures);
    let mut last_tallies = vec![Tally::default(); services.gestures.len()];
    let mut shares_sent_at = 0;
    let mut next_tick = Instant::now();
    loop {
        next_tick += to_duration(lounge.load.level().pulse_interval());
        loop {
            tokio::select! {
                biased;
                () = tokio::time::sleep_until(next_tick) => break,
                contribution = others.recv(), if is_connected => match contribution {
                    Some(contribution) => {
                        let now = services.clock.now();
                        for (key, tally) in &contribution.tallies {
                            aggregator.observe(&contribution.instance_id, key, *tally, now);
                        }
                        for gesture in &contribution.table_gestures {
                            lounge.show_table_gesture(room, gesture);
                        }
                    }
                    None => is_connected = false,
                },
            }
        }
        lounge
            .load
            .report_lateness(next_tick.elapsed().as_millis() as Milliseconds);
        if next_tick.elapsed() > Duration::from_secs(1) {
            next_tick = Instant::now(); // do not try to catch up after a long pause
        }

        let now = services.clock.now();
        let tallies = room.take_tallies();
        for (gesture, tally) in services.gestures.iter().zip(&tallies) {
            aggregator.observe(&services.instance_id, &gesture.key, *tally, now);
        }
        let table_gestures = room.take_table_gestures();
        for gesture in &table_gestures {
            lounge.show_table_gesture(room, gesture);
        }
        let has_active = tallies.iter().any(|tally| tally.active_guests > 0);
        let is_repeat_due = has_active && now - shares_sent_at >= REPEAT_SHARES_EVERY;
        if tallies != last_tallies || is_repeat_due || !table_gestures.is_empty() {
            shares_sent_at = now;
            services.pulse.publish(Contribution {
                instance_id: services.instance_id.clone(),
                show_id: room.show_id.clone(),
                sent_at: now,
                tallies: services
                    .gestures
                    .iter()
                    .map(|gesture| gesture.key.clone())
                    .zip(tallies.clone())
                    .collect(),
                table_gestures,
            });
        }
        last_tallies = tallies;

        let audience_count = room.audience();
        let audience = audience_count.unwrap_or(0).max(room.local_guests());
        let pulse = Pulse {
            audience_count,
            levels: aggregator.conclude(audience, now),
        };
        let has_burst = pulse.levels.iter().any(|(_, level)| level.burst.unwrap_or(0) > 0);
        if has_burst || pulse != room.latest().pulse {
            let pulse_frame = services.encoder.encode(&ServerEvent::Pulse(pulse.clone()), now);
            room.broadcast(
                |latest| (latest.pulse, latest.pulse_frame) = (pulse, pulse_frame),
                |shard, latest| {
                    shard.pulse.send_replace(latest.pulse_frame.clone());
                },
            );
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
        if round.is_multiple_of(REFRESH_PRESENCE_EVERY) || guests > announced {
            announced = guests;
            let _ = services
                .presence
                .refresh(&room.show_id, room.guests_with_areas(), now + PRESENCE_LASTS)
                .await;
        } else {
            announced = announced.min(guests);
        }
        round = round.wrapping_add(1);
        room.set_audience(services.presence.count(&room.show_id, now).await.ok());
    }
}

fn to_duration(milliseconds: Milliseconds) -> Duration {
    Duration::from_millis(u64::try_from(milliseconds).unwrap_or(0))
}
