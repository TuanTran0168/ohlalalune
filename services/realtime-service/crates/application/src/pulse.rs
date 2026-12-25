//! Tells the other instances what the guests here do, listens to them, and tells
//! the guests what the whole room feels like.

use std::sync::Arc;
use std::time::Duration;

use realtime_domain::gestures::{GestureDefinition, PulseAggregator, Tally};
use realtime_domain::moments::{Moment, MomentKeeper};
use realtime_domain::{Identifier, Milliseconds};
use tokio::sync::{mpsc, watch};
use tokio::time::Instant;

use crate::events::{Pulse, ServerEvent, TableGesture};
use crate::lounge::{Lounge, ShowState};
use crate::ports::{Audience, Contribution};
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
    let mut feeling = Feeling::new(&services.gestures);
    let mut keeper = MomentKeeper::default();
    let mut news = News::new(2 * services.gestures.len());
    let mut next_tick = Instant::now();
    loop {
        next_tick += to_duration(lounge.load.level().pulse_interval());
        listen(lounge, room, &mut others, &mut feeling, next_tick).await;
        lounge
            .load
            .report_lateness(next_tick.elapsed().as_millis() as Milliseconds);
        if next_tick.elapsed() > LONGEST_DELAY {
            next_tick = Instant::now();
        }

        let now = services.clock.now();
        let (people, companions) = (room.take_tallies(false), room.take_tallies(true));
        for ((gesture, people), companions) in services.gestures.iter().zip(&people).zip(&companions) {
            feeling.observe(&services.instance_id, &gesture.key, *people, *companions, now);
        }
        let table_gestures = room.take_table_gestures();
        for gesture in &table_gestures {
            lounge.show_table_gesture(room, gesture);
        }
        if news.is_worth_telling(&[people.as_slice(), &companions].concat(), now)
            || !table_gestures.is_empty()
        {
            tell_others(lounge, room, &people, &companions, table_gestures, now);
        }
        let audience = room.audience();
        let known = audience.unwrap_or_default();
        let pulse = Pulse {
            audience_count: audience.map(|audience| audience.total),
            companion_count: known.companions,
            levels: feeling
                .of_everybody
                .conclude(known.total.max(room.local_guests()), now),
        };
        // What is remembered is only what people did. Alone, this instance knows
        // only its own guests. That is not the room.
        let moment = keeper.observe(&feeling.of_people.conclude(known.people(), now), now);
        if let (Some(moment), 1..) = (moment, known.people()) {
            remember(lounge, room, &state, moment, known);
        }
        tell_guests(lounge, room, pulse, now);
    }
}

/// The room as everybody sees it, and as it would be without simulated guests.
struct Feeling {
    of_everybody: PulseAggregator,
    of_people: PulseAggregator,
}

impl Feeling {
    fn new(catalogue: &[GestureDefinition]) -> Self {
        Self {
            of_everybody: PulseAggregator::new(catalogue),
            of_people: PulseAggregator::new(catalogue),
        }
    }

    fn observe(
        &mut self,
        instance_id: &Identifier,
        key: &str,
        people: Tally,
        companions: Tally,
        now: Milliseconds,
    ) {
        self.of_people.observe(instance_id, key, people, now);
        self.of_everybody
            .observe(instance_id, key, people.with(companions), now);
    }
}

/// Takes in what other instances report until it is time for the next pulse.
async fn listen(
    lounge: &Lounge,
    room: &Room,
    others: &mut Option<mpsc::Receiver<Arc<Contribution>>>,
    feeling: &mut Feeling,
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
                let companions = contribution
                    .companion_tallies
                    .iter()
                    .find(|(known, _)| known == key)
                    .map_or_else(Tally::default, |(_, tally)| *tally);
                let people = tally.without(companions);
                feeling.observe(&contribution.instance_id, key, people, companions, now);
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
    people: &[Tally],
    companions: &[Tally],
    table_gestures: Vec<TableGesture>,
    now: Milliseconds,
) {
    let services = &lounge.services;
    let keys = || services.gestures.iter().map(|gesture| gesture.key.clone());
    let everybody = people.iter().zip(companions);
    services.pulse.publish(Contribution {
        instance_id: services.instance_id.clone(),
        show_id: room.show_id.clone(),
        sent_at: now,
        tallies: keys()
            .zip(everybody.map(|(people, companions)| people.with(*companions)))
            .collect(),
        companion_tallies: keys()
            .zip(companions.iter().copied())
            .filter(|(_, tally)| *tally != Tally::default())
            .collect(),
        table_gestures,
    });
}

fn remember(
    lounge: &Lounge,
    room: &Room,
    state: &watch::Receiver<Option<Arc<ShowState>>>,
    moment: Moment,
    audience: Audience,
) {
    let Some(show) = state.borrow().clone() else {
        return;
    };
    if !show.timeline.is_performing(moment.at) {
        return;
    }
    let performance_id = show.timeline.resolve(moment.at).current.performance_id;
    let pulse = Pulse {
        audience_count: Some(audience.people()),
        companion_count: 0,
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
