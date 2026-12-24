package show

import (
	"maps"
	"slices"
	"time"
)

// SkipCurrent ends the running segment after a short fade and moves everything
// behind it forward. Segments that already finished never change.
func (timeline Timeline) SkipCurrent(now time.Time) (Timeline, error) {
	if timeline.Mode == ModeLoop {
		return timeline, ErrCannotSkipLoop
	}
	index, position, running := timeline.running(now)
	if !running {
		return timeline, ErrNotRunning
	}
	segment := timeline.Segments[index]
	shortened := position - segment.Offset + SkipFade
	if shortened >= segment.Duration {
		return timeline, ErrAlreadyEnding
	}
	changed := timeline.copyForChange()
	changed.Segments[index].Duration = shortened
	changed.recomputeOffsets()
	return changed, nil
}

// RequestedSongCaption is what the room reads while a requested song starts.
const RequestedSongCaption = "Bài hát theo lời xin của khách trong phòng."

// FillRequestSlot replaces the default song of a slot with a requested one. The
// segment stops being a slot, so a second conductor cannot choose again.
func (timeline Timeline) FillRequestSlot(segmentID, performanceID string, performance Performance, now time.Time) (Timeline, error) {
	index := slices.IndexFunc(timeline.Segments, func(segment Segment) bool { return segment.ID == segmentID && segment.IsRequestSlot })
	if index < 0 {
		return timeline, ErrNoSuchSlot
	}
	if timeline.Status != StatusScheduled || !now.Before(timeline.segmentStart(index).Add(-RequestLockLead)) {
		return timeline, ErrSlotLocked
	}
	changed := timeline.copyForChange()
	changed.Performances = maps.Clone(timeline.Performances)
	changed.Performances[performanceID] = performance
	segment := &changed.Segments[index]
	segment.PerformanceID, segment.Duration = performanceID, performance.Duration
	segment.StagingMode = performance.PreferredStaging(segment.StagingMode)
	segment.IsRequestSlot, segment.Caption = false, RequestedSongCaption
	changed.recomputeOffsets()
	CastSingers(changed.Segments, changed.Performances)
	return changed, nil
}

// NextRequestSlot is the earliest slot that still accepts requests.
func (timeline Timeline) NextRequestSlot(now time.Time) (startsAt time.Time, exists bool) {
	if timeline.Status != StatusScheduled {
		return time.Time{}, false
	}
	for index, segment := range timeline.Segments {
		if start := timeline.segmentStart(index); segment.IsRequestSlot && now.Before(start.Add(-RequestDecisionLead)) {
			return start, true
		}
	}
	return time.Time{}, false
}

// Performs tells whether a performance is part of the running order.
func (timeline Timeline) Performs(performanceID string) bool {
	return slices.ContainsFunc(timeline.Segments, func(segment Segment) bool { return segment.PerformanceID == performanceID })
}

func (timeline Timeline) Cancel() (Timeline, error) {
	if timeline.Status != StatusScheduled {
		return timeline, ErrAlreadyOver
	}
	changed := timeline.copyForChange()
	changed.Status = StatusCancelled
	return changed, nil
}

func (timeline Timeline) Finish(now time.Time) (Timeline, error) {
	if timeline.Status != StatusScheduled {
		return timeline, ErrAlreadyOver
	}
	if timeline.Mode == ModeLoop || now.Before(timeline.EndsAt()) {
		return timeline, ErrNotRunning
	}
	changed := timeline.copyForChange()
	changed.Status = StatusFinished
	return changed, nil
}

type DecisionKind string

const (
	DecisionNone         DecisionKind = "none"
	DecisionFillSlot     DecisionKind = "fill_slot"
	DecisionWeighEncore  DecisionKind = "weigh_encore"
	DecisionFinish       DecisionKind = "finish"
	DecisionRetireStates DecisionKind = "retire_states"
)

// RetireAfter is how long a finished show stays readable in Kafka.
const RetireAfter = 48 * time.Hour

// Decision is the next thing the conductor of a show has to do, and when.
type Decision struct {
	Kind      DecisionKind
	At        time.Time
	SegmentID string
	// EncoreShare is what the room was told is needed.
	EncoreShare float64
}

// NextDecision skips the slots listed as settled, which is how "nobody asked
// for a song" is remembered without changing the timeline.
func (timeline Timeline) NextDecision(now time.Time, settledSlots map[string]bool) Decision {
	if timeline.Mode == ModeLoop && timeline.Status == StatusScheduled {
		return Decision{Kind: DecisionNone}
	}
	if timeline.Status != StatusScheduled {
		// For an always-open room this is long past. It gets a conductor only when
		// it has been closed for RetireAfter, see ShowStore.ListConducted.
		return Decision{Kind: DecisionRetireStates, At: timeline.EndsAt().Add(RetireAfter)}
	}
	for index, segment := range timeline.Segments {
		startsAt := timeline.segmentStart(index)
		if segment.IsRequestSlot && !settledSlots[segment.ID] && now.Before(startsAt.Add(-RequestLockLead)) {
			return Decision{Kind: DecisionFillSlot, At: startsAt.Add(-RequestDecisionLead), SegmentID: segment.ID}
		}
	}
	if asking, isPossible := timeline.askingForEncore(); isPossible && now.Before(timeline.encoreDeadline(asking)) {
		segment := timeline.Segments[asking]
		return Decision{Kind: DecisionWeighEncore, At: timeline.segmentStart(asking), SegmentID: segment.ID, EncoreShare: segment.EncoreShare}
	}
	return Decision{Kind: DecisionFinish, At: timeline.EndsAt()}
}

func (timeline Timeline) running(now time.Time) (index int, position time.Duration, isRunning bool) {
	position = now.Sub(timeline.StartsAt)
	if timeline.Status != StatusScheduled || position < 0 || position >= timeline.TotalDuration() {
		return 0, 0, false
	}
	return timeline.segmentAt(position), position, true
}

func (timeline Timeline) segmentStart(index int) time.Time {
	return timeline.StartsAt.Add(timeline.Segments[index].Offset)
}

func (timeline Timeline) copyForChange() Timeline {
	timeline.Segments = slices.Clone(timeline.Segments)
	timeline.Revision++
	return timeline
}

func (timeline *Timeline) recomputeOffsets() { LayOut(timeline.Segments) }

// LayOut places segments one after another.
func LayOut(segments []Segment) {
	offset := time.Duration(0)
	for index := range segments {
		segments[index].Offset = offset
		offset += segments[index].Duration
	}
}
