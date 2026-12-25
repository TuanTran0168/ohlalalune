//! Tells the other instances what the guests here do, listens to them, and tells
//! the guests what the whole room feels like.

use std::sync::Arc;
use std::time::Duration;

use realtime_domain::gestures::{PulseAggregator, Tally};
use realtime_domain::moments::{Moment, MomentKeeper};
use realtime_domain::Milliseconds;
use tokio::sync::{mpsc, watch};
use tokio::time::Instant;

use crate::events::{Pulse, ServerEvent, TableGesture};
use crate::lounge::{Lounge, ShowState};
use crate::ports::Contribution;
use crate::room::Room;
use crate::stage::to_duration;

/// Shares are repeated, because other instances forget them after two seconds.
const REPEAT_SHARES_EVERY: Milliseconds = 1_000;
/// After a longer pause the missed pulses are not made up for.
const LONGEST_DELAY: Duration = Duration::from_secs(1);

pub(crate) async fn exchange(
    lounge: &Arc<Lounge>,
    room: &Arc<Room>,
    state: watch::Receiver<Option<Arc<ShowState>>>,
) {
    let services = &lounge.services;
    let mut others = Some(services.pulse.join(&room.show_id));
    let mut aggregator = PulseAggregator::new(&services.gestures);
    let mut keeper = MomentKeeper::default();
    let mut news = News::new(services.gestures.len());
    let mut next_tick = Instant::now();
    loop {
        next_tick += to_duration(lounge.load.level().pulse_interval());
        listen(lounge, room, &mut others, &mut aggregator, next_tick).await;
        lounge
            .load
            .report_lateness(next_tick.elapsed().as_millis() as Milliseconds);
        if next_tick.elapsed() > LONGEST_DELAY {
            next_tick = Instant::now();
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
        if news.is_worth_telling(&tallies, now) || !table_gestures.is_empty() {
            tell_others(lounge, room, tallies, table_gestures, now);
        }
        let audience_count = room.audience();
        let audience = audience_count.unwrap_or(0).max(room.local_guests());
        let pulse = Pulse {
            audience_count,
            levels: aggregator.conclude(audience, now),
        };
        // Alone, this instance knows only its own guests. That is not the room.
        let moment = keeper.observe(&pulse.levels, now);
        if let (Some(moment), Some(1..)) = (moment, audience_count) {
            remember(lounge, room, &state, moment, audience_count);
        }
        tell_guests(lounge, room, pulse, now);
    }
}

/// Takes in what other instances report until it is time for the next pulse.
async fn listen(
    lounge: &Lounge,
    room: &Room,
    others: &mut Option<mpsc::Receiver<Arc<Contribution>>>,
    aggregator: &mut PulseAggregator,
    until: Instant,
) {
    let hear = async {
        while let Some(receiver) = others.as_mut() {
            let Some(contribution) = receiver.recv().await else {
                *others = None; // nobody can be heard any more
                break;
            };
            let now = lounge.services.clock.now();
            for (key, tally) in &contribution.tallies {
                aggregator.observe(&contribution.instance_id, key, *tally, now);
            }
            for gesture in &contribution.table_gestures {
                lounge.show_table_gesture(room, gesture);
            }
        }
        std::future::pending::<()>().await;
    };
    // The deadline comes first: a busy room must not delay its own pulse.
    tokio::select! {
        biased;
        () = tokio::time::sleep_until(until) => {}
        () = hear => {}
    }
}

/// Decides whether the other instances have to hear about this pulse.
struct News {
    told: Vec<Tally>,
    told_at: Milliseconds,
}

impl News {
    fn new(gesture_count: usize) -> Self {
        Self {
            told: vec![Tally::default(); gesture_count],
            told_at: 0,
        }
    }

    fn is_worth_telling(&mut self, tallies: &[Tally], now: Milliseconds) -> bool {
        // Counts are new every time, even when the number is the same as before.
        let has_counts = tallies.iter().any(|tally| tally.count > 0);
        let has_active = tallies.iter().any(|tally| tally.active_guests > 0);
        let is_repeat_due = has_active && now - self.told_at >= REPEAT_SHARES_EVERY;
        let is_worth_telling = has_counts || is_repeat_due || tallies != self.told;
        if is_worth_telling {
            self.told = tallies.to_vec();
            self.told_at = now;
        }
        is_worth_telling
    }
}

fn tell_others(
    lounge: &Lounge,
    room: &Room,
    tallies: Vec<Tally>,
    table_gestures: Vec<TableGesture>,
    now: Milliseconds,
) {
    let services = &lounge.services;
    let keys = services.gestures.iter().map(|gesture| gesture.key.clone());
    services.pulse.publish(Contribution {
        instance_id: services.instance_id.clone(),
        show_id: room.show_id.clone(),
        sent_at: now,
        tallies: keys.zip(tallies).collect(),
        table_gestures,
    });
}

fn remember(
    lounge: &Lounge,
    room: &Room,
    state: &watch::Receiver<Option<Arc<ShowState>>>,
    moment: Moment,
    audience_count: Option<u64>,
) {
    let Some(show) = state.borrow().clone() else {
        return;
    };
    if !show.timeline.is_performing(moment.at) {
        return;
    }
    let performance_id = show.timeline.resolve(moment.at).current.performance_id;
    let pulse = Pulse {
        audience_count,
        levels: moment.levels,
    };
    let journal = &lounge.services.journal;
    if journal
        .record_moment(&room.show_id, moment.at, performance_id.as_ref(), &pulse)
        .is_err()
    {
        tracing::warn!(show_id = %room.show_id, "a moment was lost");
    }
}

fn tell_guests(lounge: &Lounge, room: &Room, pulse: Pulse, now: Milliseconds) {
    let has_burst = pulse.levels.iter().any(|(_, level)| level.burst.unwrap_or(0) > 0);
    if !has_burst && pulse == room.latest().pulse {
        return;
    }
    let frame = lounge
        .services
        .encoder
        .encode(&ServerEvent::Pulse(pulse.clone()), now);
    room.broadcast(
        |latest| (latest.pulse, latest.pulse_frame) = (pulse, frame),
        |shard, latest| {
            shard.pulse.send_replace(latest.pulse_frame.clone());
        },
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_same_count_twice_is_news_twice() {
        let mut news = News::new(1);
        let clap = [Tally {
            count: 1,
            active_guests: 0,
        }];
        let nothing = [Tally::default()];
        assert!(news.is_worth_telling(&clap, 0));
        assert!(news.is_worth_telling(&clap, 250));
        assert!(news.is_worth_telling(&nothing, 500));
        assert!(!news.is_worth_telling(&nothing, 750));
        let light = [Tally {
            count: 0,
            active_guests: 1,
        }];
        assert!(news.is_worth_telling(&light, 1_000));
        assert!(!news.is_worth_telling(&light, 1_250));
        assert!(news.is_worth_telling(&light, 2_000), "others forget it otherwise");
    }
}
