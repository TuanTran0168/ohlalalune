//! One guest on one connection. The adapter that owns the socket calls `handle`
//! for what arrives and waits on `next_frame` for what must be sent.

use std::collections::HashSet;
use std::sync::{Arc, Mutex};

use realtime_domain::chat::{clean_text, Draft, Rejection};
use realtime_domain::gestures::Aggregation;
use realtime_domain::load::LoadLevel;
use realtime_domain::playback::{CurrentSong, PlaybackCorrector, PlaybackReport};
use realtime_domain::timeline::SegmentKind;
use realtime_domain::{Identifier, Milliseconds};
use tokio::sync::{mpsc, watch};

use crate::activity::Activity;
use crate::events::{ChatEntry, ChatScope, ClientCommand, Frame, ServerEvent, TableGesture};
use crate::lounge::{Lounge, Show};
use crate::room::{lock, CueFrame, Member, Place, Room, Shard};

pub struct Session {
    lounge: Arc<Lounge>,
    show: Arc<Show>,
    room: Arc<Room>,
    member: Arc<Member>,
    shard: Arc<Shard>,
    private: mpsc::Receiver<Frame>,
    cue: watch::Receiver<Arc<CueFrame>>,
    content: watch::Receiver<Frame>,
    pulse: watch::Receiver<Frame>,
    load: watch::Receiver<LoadLevel>,
    report_interval: Milliseconds,
    corrector: PlaybackCorrector,
    /// Shared with the other connections of the same guest.
    activity: Arc<Mutex<Activity>>,
    /// Gestures switched on from here, by position in the catalogue.
    active: HashSet<usize>,
    can_chat: bool,
}

impl Session {
    pub(crate) fn new(
        lounge: Arc<Lounge>,
        show: Arc<Show>,
        room: Arc<Room>,
        place: Place,
        can_chat: bool,
        now: Milliseconds,
    ) -> Self {
        lounge.statistics.connections.increase();
        let Place {
            member,
            shard,
            private,
        } = place;
        let activity = show
            .activities
            .of(&member.guest_id, &lounge.services.gestures, now);
        let load = lounge.load.subscribe();
        let report_interval = load.borrow().report_interval();
        Self {
            corrector: PlaybackCorrector::new(lounge.services.corrections),
            cue: shard.cue.subscribe(),
            content: shard.content.subscribe(),
            pulse: shard.pulse.subscribe(),
            lounge,
            show,
            room,
            member,
            shard,
            private,
            load,
            report_interval,
            activity,
            active: HashSet::new(),
            can_chat,
        }
    }

    pub fn guest_id(&self) -> &Identifier {
        &self.member.guest_id
    }

    /// The next thing to send, or `None` when the connection should be closed.
    /// It may be cancelled at any time without losing a frame.
    pub async fn next_frame(&mut self) -> Option<Frame> {
        loop {
            tokio::select! {
                biased;
                () = self.member.closing.cancelled() => return None,
                frame = self.private.recv() => return frame,
                // Content comes first: a cue may refer to a song that is new.
                changed = self.content.changed() => {
                    changed.ok()?;
                    return Some(self.content.borrow_and_update().clone());
                }
                changed = self.cue.changed() => {
                    changed.ok()?;
                    let cue = self.cue.borrow_and_update().clone();
                    self.stop_unavailable_gestures(cue.cue.current.kind);
                    return Some(cue.frame.clone());
                }
                changed = self.pulse.changed() => {
                    changed.ok()?;
                    return Some(self.pulse.borrow_and_update().clone());
                }
                changed = self.load.changed() => {
                    changed.ok()?;
                    let report_interval = self.load.borrow_and_update().report_interval();
                    if report_interval != self.report_interval {
                        self.report_interval = report_interval;
                        return Some(self.encode(&ServerEvent::Tuning { report_interval }));
                    }
                }
            }
        }
    }

    pub fn handle(&mut self, command: ClientCommand) -> Option<Frame> {
        self.lounge.statistics.commands_received.increase();
        let now = self.lounge.services.clock.now();
        let answer = match command {
            ClientCommand::ClockPing { client_sent_at } => Some(ServerEvent::ClockPong {
                client_sent_at,
                server_received_at: now,
            }),
            ClientCommand::Playback(report) => self.correct_playback(&report, now),
            ClientCommand::Gesture { key, is_active } => {
                self.perform_gesture(&key, is_active, now);
                None
            }
            ClientCommand::Chat {
                client_message_id,
                scope,
                text,
            } => match self.post_chat(scope, &text, now) {
                Ok(()) => {
                    self.lounge.statistics.chat_accepted.increase();
                    None
                }
                Err(reason) => {
                    self.lounge.statistics.chat_rejected.increase();
                    Some(ServerEvent::ChatRejected {
                        client_message_id,
                        reason,
                    })
                }
            },
        };
        answer.map(|event| self.encode(&event))
    }

    fn encode(&self, event: &ServerEvent) -> Frame {
        let services = &self.lounge.services;
        services.encoder.encode(event, services.clock.now())
    }

    fn correct_playback(&mut self, report: &PlaybackReport, now: Milliseconds) -> Option<ServerEvent> {
        let song = {
            let cue = self.cue.borrow();
            let current = &cue.cue.current;
            current
                .ends_at
                .filter(|_| current.kind == SegmentKind::Song)
                .map(|ends_at| CurrentSong {
                    segment_id: current.segment_id.clone(),
                    starts_at: current.starts_at,
                    ends_at,
                })
        };
        let assessment = self.corrector.assess(report, song.as_ref(), now);
        if let Some(drift) = assessment.drift.filter(|_| report.is_following_show) {
            self.lounge.statistics.record_drift(drift);
        }
        let instruction = assessment.instruction?;
        self.lounge.statistics.corrections.increase();
        Some(ServerEvent::Seek(instruction))
    }

    fn perform_gesture(&mut self, key: &str, is_active: Option<bool>, now: Milliseconds) {
        let lounge = self.lounge.clone();
        let catalogue = &lounge.services.gestures;
        let Some(index) = catalogue.iter().position(|gesture| &*gesture.key == key) else {
            return;
        };
        let gesture = &catalogue[index];
        let is_share = gesture.is(Aggregation::Share);
        let wants_to_stop = is_share && is_active == Some(false);
        let is_available = gesture.available_in.contains(&self.cue.borrow().cue.current.kind);
        // Switching something off is always allowed, or it would stay on.
        if !wants_to_stop && !(is_available && lock(&self.activity).may_gesture(index, now)) {
            lounge.statistics.gestures_dropped.increase();
            return;
        }
        if is_share {
            if wants_to_stop {
                self.switch_off(index);
            } else {
                self.switch_on(index);
            }
        } else {
            self.shard.count_gesture(index, self.member.is_companion);
        }
        if gesture.is(Aggregation::Table) {
            if let Some(table) = lock(&self.show.seating).table_of(&self.member.guest_id) {
                let gesture = TableGesture {
                    table_id: table.id.clone(),
                    key: gesture.key.clone(),
                    guest_id: self.member.guest_id.clone(),
                    display_name: self.member.display_name.clone(),
                };
                self.room.queue_table_gesture(gesture);
            }
        }
    }

    fn switch_on(&mut self, index: usize) {
        if self.active.insert(index) && lock(&self.activity).switch_on(index) {
            self.shard.set_active(index, true, self.member.is_companion);
        }
    }

    fn switch_off(&mut self, index: usize) {
        if self.active.remove(&index) && lock(&self.activity).switch_off(index) {
            self.shard.set_active(index, false, self.member.is_companion);
        }
    }

    fn stop_unavailable_gestures(&mut self, kind: SegmentKind) {
        let catalogue = &self.lounge.services.gestures;
        let is_over = |index: &usize| !catalogue[*index].available_in.contains(&kind);
        let over: Vec<_> = self.active.iter().copied().filter(is_over).collect();
        over.into_iter().for_each(|index| self.switch_off(index));
    }

    fn post_chat(&self, scope: ChatScope, raw: &str, now: Milliseconds) -> Result<(), Rejection> {
        if !self.can_chat {
            return Err(Rejection::NotAllowed);
        }
        if self.lounge.is_muted(&self.member.guest_id, now) {
            return Err(Rejection::Muted);
        }
        let text = clean_text(raw).ok_or(Rejection::InvalidText)?;
        let channel_id = match scope {
            ChatScope::Area => self
                .room
                .area_of(&self.member.guest_id)
                .ok_or(Rejection::Unavailable)?,
            ChatScope::Table => lock(&self.show.seating)
                .table_of(&self.member.guest_id)
                .ok_or(Rejection::NoTable)?
                .id
                .clone(),
        };
        let pause = lock(&self.show.chat).pause(&channel_id, now);
        // Held to the end: two connections of one guest must not both get through.
        let mut activity = lock(&self.activity);
        if !activity.has_paused(pause, now) {
            return Err(Rejection::TooFast);
        }
        let services = &self.lounge.services;
        services.moderation.check(&Draft {
            text: &text,
            previous_texts: activity.previous_texts(),
        })?;
        let entry = ChatEntry {
            message_id: services.identifiers.new_id(),
            scope,
            guest_id: self.member.guest_id.clone(),
            display_name: self.member.display_name.clone(),
            text: text.as_str().into(),
            sent_at: now,
            is_companion: self.member.is_companion,
        };
        services
            .journal
            .record_chat(&self.room.show_id, &channel_id, &entry)
            .map_err(|_| Rejection::Unavailable)?;
        // Nobody can report a simulated guest, who only says what is written for it.
        if !entry.is_companion {
            services.archive.keep(&self.room.show_id, &entry);
        }
        activity.remember_text(text, now);
        Ok(())
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let now = self.lounge.services.clock.now();
        for index in std::mem::take(&mut self.active) {
            if lock(&self.activity).switch_off(index) {
                self.shard.set_active(index, false, self.member.is_companion);
            }
        }
        lock(&self.activity).leave(now);
        self.room.leave(&self.member, &self.shard, now);
        self.room.release();
        self.lounge.statistics.connections.decrease();
        if self.room.closing.is_cancelled() {
            self.lounge.forget_room(&self.room);
        }
    }
}
