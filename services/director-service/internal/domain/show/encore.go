package show

import (
	"errors"
	"maps"
	"time"
)

const (
	// EncoreShare is which part of the room has to ask for one more song.
	EncoreShare = 0.5
	// EncoreListen is how long a room that may ask for more is listened to.
	EncoreListen = 40 * time.Second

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
	index, position, isRunning := timeline.running(now)
	if !isRunning || timeline.Segments[index].EncoreShare == 0 || !now.Before(timeline.encoreDeadline(index)) {
		return timeline, ErrNoEncore
	}
	changed := timeline.copyForChange()
	changed.Performances = maps.Clone(timeline.Performances)
	changed.Performances[encore.PerformanceID] = encore.Performance

	farewell := &changed.Segments[index]
	farewell.Duration, farewell.EncoreShare = position-farewell.Offset+SkipFade, 0
	singer := encore.Performance.singer()
	changed.Segments = append(changed.Segments,
		Segment{ID: encoreWalkOnID, Kind: SegmentWalkOn, Duration: encoreWalkOn, Singer: singer, Caption: encoreCaption},
		Segment{ID: encoreSongID, Kind: SegmentSong, Duration: encore.Performance.Duration, PerformanceID: encore.PerformanceID, StagingMode: encore.StagingMode, Singer: singer},
		Segment{ID: encoreGoodbyeID, Kind: SegmentFinale, Duration: encoreGoodbye, Singer: singer, Caption: farewell.Caption},
	)
	changed.recomputeOffsets()
	return changed, nil
}

// encoreDeadline leaves enough of the goodbye to fade.
func (timeline Timeline) encoreDeadline(index int) time.Time {
	return timeline.segmentStart(index).Add(timeline.Segments[index].Duration - SkipFade)
}
