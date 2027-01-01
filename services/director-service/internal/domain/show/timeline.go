// Package show holds the timeline of an evening and the rules for changing it.
// Nothing here reads a clock or performs I/O: the current time is an argument.
package show

import (
	"errors"
	"slices"
	"time"
)

type Status string

const (
	StatusScheduled Status = "scheduled"
	StatusFinished  Status = "finished"
	StatusCancelled Status = "cancelled"
)

type Mode string

const (
	ModeOnce Mode = "once"
	ModeLoop Mode = "loop"
)

type SegmentKind string

const (
	SegmentBlackout  SegmentKind = "blackout"
	SegmentWalkOn    SegmentKind = "walk_on"
	SegmentSong      SegmentKind = "song"
	SegmentInterlude SegmentKind = "interlude"
	SegmentFinale    SegmentKind = "finale"
)

// These kinds exist only in a cue: they describe the time around the segments.
const (
	SegmentClosed    SegmentKind = "closed"
	SegmentWaiting   SegmentKind = "waiting"
	SegmentFinished  SegmentKind = "finished"
	SegmentCancelled SegmentKind = "cancelled"
)

const (
	// SkipFade leaves the browser time to bring the lights down.
	SkipFade = 3 * time.Second
	// RequestDecisionLead is how long before a request slot the song is chosen.
	RequestDecisionLead = 30 * time.Second
	// RequestLockLead is when the slot stops changing, so players can prepare.
	RequestLockLead = 10 * time.Second
)

var (
	ErrNotRunning     = errors.New("the show is not running")
	ErrAlreadyEnding  = errors.New("the current segment is already ending")
	ErrCannotSkipLoop = errors.New("a segment of an always-open room cannot be skipped")
	ErrSlotLocked     = errors.New("the request slot can no longer change")
	ErrNoSuchSlot     = errors.New("there is no such request slot")
	ErrAlreadyOver    = errors.New("the show is already over")
)

type Timeline struct {
	ShowID       string
	Revision     int64
	Title        string
	Status       Status
	Mode         Mode
	SceneryKeys  []string
	DayParts     []DayPart // empty when the music does not follow the hour
	Scenes       map[string]Scene
	DoorsOpenAt  time.Time
	StartsAt     time.Time
	Segments     []Segment
	Performances map[string]Performance
}

type Segment struct {
	ID            string
	Kind          SegmentKind
	Offset        time.Duration
	Duration      time.Duration
	PerformanceID string
	StagingMode   StagingMode
	Singer        Singer
	Costume       string
	IsRequestSlot bool
	Caption       string
	// EncoreShare is which part of the room has to ask for one more song. It is 0
	// when there is none.
	EncoreShare float64
	// RequestID names the wish of a guest for which a music room plays this.
	RequestID string
}

// Cue tells a browser what is on stage now and what follows. Order grows with
// revision, loop and segment, so the newest cue can always be recognised.
type Cue struct {
	Order      [3]int64
	SceneryKey string
	Theme      string // of this part of the day
	Current    CueSegment
	Next       *CueSegment
}

type CueSegment struct {
	SegmentID     string
	Kind          SegmentKind
	StartsAt      time.Time
	EndsAt        time.Time // zero when nothing follows
	PerformanceID string
	StagingMode   StagingMode
	Singer        Singer
	Costume       string
	Caption       string
	EncoreShare   float64
}

const (
	orderClosed  = -2
	orderWaiting = -1
)

func (timeline Timeline) TotalDuration() time.Duration {
	if len(timeline.Segments) == 0 {
		return 0
	}
	last := timeline.Segments[len(timeline.Segments)-1]
	return last.Offset + last.Duration
}

func (timeline Timeline) EndsAt() time.Time { return timeline.StartsAt.Add(timeline.TotalDuration()) }

// IsOver tells whether nothing more will happen: an always-open room ends only
// when somebody closes it.
func (timeline Timeline) IsOver(now time.Time) bool {
	return timeline.Status != StatusScheduled || (timeline.Mode == ModeOnce && !now.Before(timeline.EndsAt()))
}

// Resolve answers "what is happening at this moment". The Rust realtime service
// has the same function; contracts/fixtures/timeline keeps the two identical.
func (timeline Timeline) Resolve(now time.Time) Cue {
	afterLast := int64(len(timeline.Segments))
	firstScenery := timeline.sceneryOf(0)
	if timeline.Status == StatusCancelled {
		return Cue{
			Order: [3]int64{timeline.Revision, 0, afterLast}, SceneryKey: firstScenery,
			Current: CueSegment{SegmentID: string(SegmentCancelled), Kind: SegmentCancelled, StartsAt: timeline.DoorsOpenAt},
		}
	}
	waiting := CueSegment{SegmentID: string(SegmentWaiting), Kind: SegmentWaiting, StartsAt: timeline.DoorsOpenAt, EndsAt: timeline.StartsAt}
	if now.Before(timeline.DoorsOpenAt) {
		return Cue{
			Order: [3]int64{timeline.Revision, 0, orderClosed}, SceneryKey: firstScenery,
			Current: CueSegment{SegmentID: string(SegmentClosed), Kind: SegmentClosed, StartsAt: time.UnixMilli(0), EndsAt: timeline.DoorsOpenAt},
			Next:    &waiting,
		}
	}
	if now.Before(timeline.StartsAt) {
		first := timeline.cueSegment(0, 0)
		return Cue{Order: [3]int64{timeline.Revision, 0, orderWaiting}, SceneryKey: firstScenery, Current: waiting, Next: &first}
	}

	total := timeline.TotalDuration()
	position := now.Sub(timeline.StartsAt)
	loop := int64(0)
	if timeline.Mode == ModeLoop {
		loop = int64(position / total)
		position %= total
	} else if position >= total {
		return Cue{Order: [3]int64{timeline.Revision, 0, afterLast}, SceneryKey: firstScenery, Current: timeline.finished()}
	}
	index := timeline.segmentAt(position)
	next := timeline.finished()
	if index+1 < len(timeline.Segments) {
		next = timeline.cueSegment(index+1, loop)
	} else if timeline.Mode == ModeLoop {
		next = timeline.cueSegment(0, loop+1)
	}
	cue := Cue{
		Order: [3]int64{timeline.Revision, loop, int64(index)}, SceneryKey: timeline.sceneryOf(loop),
		Current: timeline.cueSegment(index, loop), Next: &next,
	}
	if part, hasParts := timeline.dayPartAt(position); hasParts {
		cue.SceneryKey, cue.Theme = part.SceneryKey, part.Theme
	}
	return cue
}

// Cues are what a guest who stayed from the first minute to the last was told.
func (timeline Timeline) Cues() []Cue {
	cues := make([]Cue, 0, len(timeline.Segments)+1)
	for index := range timeline.Segments {
		cues = append(cues, timeline.Resolve(timeline.segmentStart(index)))
	}
	return append(cues, timeline.Resolve(timeline.EndsAt()))
}

func (timeline Timeline) segmentAt(position time.Duration) int {
	index, found := slices.BinarySearchFunc(timeline.Segments, position, func(segment Segment, target time.Duration) int {
		return int(segment.Offset - target)
	})
	if found {
		return index
	}
	return index - 1
}

func (timeline Timeline) sceneryOf(loop int64) string {
	return timeline.SceneryKeys[loop%int64(len(timeline.SceneryKeys))]
}

func (timeline Timeline) finished() CueSegment {
	return CueSegment{SegmentID: string(SegmentFinished), Kind: SegmentFinished, StartsAt: timeline.EndsAt()}
}

func (timeline Timeline) cueSegment(index int, loop int64) CueSegment {
	segment := timeline.Segments[index]
	startsAt := timeline.StartsAt.Add(time.Duration(loop)*timeline.TotalDuration() + segment.Offset)
	return CueSegment{
		SegmentID: segment.ID, Kind: segment.Kind, StartsAt: startsAt, EndsAt: startsAt.Add(segment.Duration),
		PerformanceID: segment.PerformanceID, StagingMode: segment.StagingMode, Singer: segment.Singer, Costume: segment.Costume, Caption: segment.Caption,
		EncoreShare: segment.EncoreShare,
	}
}
