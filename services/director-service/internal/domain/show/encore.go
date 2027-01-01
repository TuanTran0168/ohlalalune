package show

import (
	"errors"
	"maps"
	"slices"
	"time"
)

const (
	// EncoreShare is which part of the room has to ask for one more song.
	EncoreShare = 0.5
	// EncoreListen is how long a room can ask for more.
	EncoreListen = 32 * time.Second
	// EncoreCount is the goodbye after that. What was asked in the last second
	// still has to reach the conductor.
	EncoreCount = 8 * time.Second

	encoreWalkOn  = 6 * time.Second
	encoreGoodbye = 20 * time.Second
	encoreCaption = "Cả phòng còn muốn nghe, nên ca sĩ quay lại."

	encoreWalkOnID  = "encore-walk-on"
	encoreSongID    = "encore-song"
	encoreGoodbyeID = "encore-goodbye"
)

var ErrNoEncore = errors.New("nobody can ask for one more song now")

// Encore is prepared before the show. Guests hear of it only when it is sung, so
// it is not part of the timeline.
type Encore struct {
	PerformanceID string
	Performance   Performance
	StagingMode   StagingMode
}

// AddEncore lets the goodbye fade and brings the singer back, once. Those who say
// goodbye now do not change places with whoever sings the encore.
func (timeline Timeline) AddEncore(encore Encore, now time.Time) (Timeline, error) {
	asking, isPossible := timeline.askingForEncore()
	index, position, isRunning := timeline.running(now)
	if !isPossible || !isRunning || index < asking || !now.Before(timeline.encoreDeadline(asking)) {
		return timeline, ErrNoEncore
	}
	changed := timeline.copyForChange()
	changed.Performances = maps.Clone(timeline.Performances)
	changed.Performances[encore.PerformanceID] = encore.Performance

	changed.Segments = changed.Segments[:index+1]
	farewell := &changed.Segments[index]
	farewell.Duration, farewell.EncoreShare = position-farewell.Offset+SkipFade, 0
	caption, singer, costume := farewell.Caption, encore.Performance.singer(), encore.Performance.Costume
	changed.Segments = append(changed.Segments,
		Segment{ID: encoreWalkOnID, Kind: SegmentWalkOn, Duration: encoreWalkOn, Singer: singer, Costume: costume, Caption: encoreCaption},
		Segment{ID: encoreSongID, Kind: SegmentSong, Duration: encore.Performance.Duration, PerformanceID: encore.PerformanceID, StagingMode: encore.StagingMode, Singer: singer, Costume: costume},
		Segment{ID: encoreGoodbyeID, Kind: SegmentFinale, Duration: encoreGoodbye, Singer: singer, Costume: costume, Caption: caption},
	)
	changed.recomputeOffsets()
	return changed, nil
}

// askingForEncore finds the segment in which the room can ask, unless the singer
// came back already.
func (timeline Timeline) askingForEncore() (index int, isPossible bool) {
	if slices.ContainsFunc(timeline.Segments, func(segment Segment) bool { return segment.ID == encoreSongID }) {
		return 0, false
	}
	index = slices.IndexFunc(timeline.Segments, func(segment Segment) bool { return segment.EncoreShare > 0 })
	return index, index >= 0
}

// encoreDeadline leaves enough of the goodbye after the asking to fade.
func (timeline Timeline) encoreDeadline(asking int) time.Time {
	goodbye := min(asking+1, len(timeline.Segments)-1)
	return timeline.segmentStart(goodbye).Add(timeline.Segments[goodbye].Duration - SkipFade)
}
