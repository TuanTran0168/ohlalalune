use crate::{Identifier, Milliseconds};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShowStatus {
    Scheduled,
    Finished,
    Cancelled,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShowMode {
    Once,
    Loop,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SegmentKind {
    Closed,
    Waiting,
    Blackout,
    WalkOn,
    Song,
    Interlude,
    Finale,
    Finished,
    Cancelled,
}

impl SegmentKind {
    pub const fn key(self) -> &'static str {
        match self {
            Self::Closed => "closed",
            Self::Waiting => "waiting",
            Self::Blackout => "blackout",
            Self::WalkOn => "walk_on",
            Self::Song => "song",
            Self::Interlude => "interlude",
            Self::Finale => "finale",
            Self::Finished => "finished",
            Self::Cancelled => "cancelled",
        }
    }

    pub fn from_key(key: &str) -> Option<Self> {
        [
            Self::Closed,
            Self::Waiting,
            Self::Blackout,
            Self::WalkOn,
            Self::Song,
            Self::Interlude,
            Self::Finale,
            Self::Finished,
            Self::Cancelled,
        ]
        .into_iter()
        .find(|kind| kind.key() == key)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Timeline {
    pub show_id: Identifier,
    pub revision: i64,
    pub status: ShowStatus,
    pub mode: ShowMode,
    pub scenery_keys: Vec<Identifier>,
    /// Empty in a show whose music does not follow the hour.
    pub day_parts: Vec<DayPart>,
    pub doors_open_at: Milliseconds,
    pub starts_at: Milliseconds,
    pub segments: Vec<Segment>,
}

/// A stretch of a round that lasts one day.
#[derive(Debug, Clone, PartialEq)]
pub struct DayPart {
    pub offset: Milliseconds,
    pub theme: Identifier,
    pub scenery_key: Identifier,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Segment {
    pub id: Identifier,
    pub kind: SegmentKind,
    pub offset: Milliseconds,
    pub duration: Milliseconds,
    pub performance_id: Option<Identifier>,
    pub staging_mode: Option<Identifier>,
    pub singer_key: Option<Identifier>,
    pub costume_key: Option<Identifier>,
    pub caption: Option<Identifier>,
    pub encore_share: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum InvalidTimeline {
    #[error("the timeline has no segments")]
    NoSegments,
    #[error("the timeline has no scenery")]
    NoScenery,
    #[error("the segments do not follow one another")]
    BrokenOrder,
}

/// `order` is `[revision, loop, segment]`: the newest cue always compares greater.
#[derive(Debug, Clone, PartialEq)]
pub struct Cue {
    pub order: [i64; 3],
    pub scenery_key: Identifier,
    pub theme: Option<Identifier>,
    pub current: CueSegment,
    pub next: Option<CueSegment>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CueSegment {
    pub segment_id: Identifier,
    pub kind: SegmentKind,
    pub starts_at: Milliseconds,
    pub ends_at: Option<Milliseconds>,
    pub performance_id: Option<Identifier>,
    pub staging_mode: Option<Identifier>,
    pub singer_key: Option<Identifier>,
    pub costume_key: Option<Identifier>,
    pub caption: Option<Identifier>,
    /// Which part of the room has to ask for one more song, if there is one.
    pub encore_share: Option<f64>,
}

const ORDER_CLOSED: i64 = -2;
const ORDER_WAITING: i64 = -1;

impl CueSegment {
    pub fn song_started_at(&self) -> Option<Milliseconds> {
        (self.kind == SegmentKind::Song).then_some(self.starts_at)
    }
}

impl Timeline {
    /// `resolve` relies on these properties, so a timeline is checked once when
    /// it arrives instead of on every use.
    pub fn validate(&self) -> Result<(), InvalidTimeline> {
        if self.segments.is_empty() {
            return Err(InvalidTimeline::NoSegments);
        }
        if self.scenery_keys.is_empty() {
            return Err(InvalidTimeline::NoScenery);
        }
        let mut expected = 0;
        for segment in &self.segments {
            if segment.offset != expected || segment.duration <= 0 {
                return Err(InvalidTimeline::BrokenOrder);
            }
            expected += segment.duration;
        }
        Ok(())
    }

    pub fn total_duration(&self) -> Milliseconds {
        self.segments.last().map_or(0, |last| last.offset + last.duration)
    }

    pub fn ends_at(&self) -> Milliseconds {
        self.starts_at + self.total_duration()
    }

    /// Whether this moment of the show is worth remembering. A room that is
    /// always open would be remembered without end.
    pub fn is_performing(&self, at: Milliseconds) -> bool {
        let is_over = self.mode == ShowMode::Once && at >= self.ends_at();
        self.status == ShowStatus::Scheduled && at >= self.starts_at && !is_over
    }

    /// Answers "what is happening at this moment". The Director has the same
    /// function in Go; `contracts/fixtures/timeline` keeps the two identical.
    pub fn resolve(&self, now: Milliseconds) -> Cue {
        let after_last = self.segments.len() as i64;
        let cue = |loop_index, segment, current, next| Cue {
            order: [self.revision, loop_index, segment],
            scenery_key: self.scenery_of(loop_index),
            theme: None,
            current,
            next,
        };
        if self.status == ShowStatus::Cancelled {
            return cue(
                0,
                after_last,
                CueSegment::outside(SegmentKind::Cancelled, self.doors_open_at, None),
                None,
            );
        }
        let waiting = CueSegment::outside(SegmentKind::Waiting, self.doors_open_at, Some(self.starts_at));
        if now < self.doors_open_at {
            let closed = CueSegment::outside(SegmentKind::Closed, 0, Some(self.doors_open_at));
            return cue(0, ORDER_CLOSED, closed, Some(waiting));
        }
        if now < self.starts_at {
            return cue(0, ORDER_WAITING, waiting, Some(self.cue_segment(0, 0)));
        }

        let total = self.total_duration().max(1);
        let elapsed = now - self.starts_at;
        let finished = CueSegment::outside(SegmentKind::Finished, self.ends_at(), None);
        let (loop_index, position) = match self.mode {
            ShowMode::Loop => (elapsed / total, elapsed % total),
            ShowMode::Once if elapsed >= total => return cue(0, after_last, finished, None),
            ShowMode::Once => (0, elapsed),
        };
        let index = self
            .segments
            .partition_point(|segment| segment.offset <= position)
            .saturating_sub(1);
        let next = match self.mode {
            _ if index + 1 < self.segments.len() => self.cue_segment(index + 1, loop_index),
            ShowMode::Loop => self.cue_segment(0, loop_index + 1),
            ShowMode::Once => finished,
        };
        let mut playing = cue(
            loop_index,
            index as i64,
            self.cue_segment(index, loop_index),
            Some(next),
        );
        if let Some(part) = self.day_part_at(position) {
            playing.scenery_key = part.scenery_key.clone();
            playing.theme = Some(part.theme.clone());
        }
        playing
    }

    fn day_part_at(&self, position: Milliseconds) -> Option<&DayPart> {
        self.day_parts.iter().rfind(|part| part.offset <= position)
    }

    fn scenery_of(&self, loop_index: i64) -> Identifier {
        let index = loop_index.rem_euclid(self.scenery_keys.len().max(1) as i64) as usize;
        self.scenery_keys
            .get(index)
            .cloned()
            .unwrap_or_else(|| Identifier::from(""))
    }

    fn cue_segment(&self, index: usize, loop_index: i64) -> CueSegment {
        let segment = &self.segments[index];
        let starts_at = self.starts_at + loop_index * self.total_duration() + segment.offset;
        CueSegment {
            segment_id: segment.id.clone(),
            kind: segment.kind,
            starts_at,
            ends_at: Some(starts_at + segment.duration),
            performance_id: segment.performance_id.clone(),
            staging_mode: segment.staging_mode.clone(),
            singer_key: segment.singer_key.clone(),
            costume_key: segment.costume_key.clone(),
            caption: segment.caption.clone(),
            encore_share: segment.encore_share,
        }
    }
}

impl CueSegment {
    /// The time around the segments has no song, no staging and no singer.
    fn outside(kind: SegmentKind, starts_at: Milliseconds, ends_at: Option<Milliseconds>) -> Self {
        Self {
            segment_id: Identifier::from(kind.key()),
            kind,
            starts_at,
            ends_at,
            performance_id: None,
            staging_mode: None,
            singer_key: None,
            costume_key: None,
            caption: None,
            encore_share: None,
        }
    }
}
