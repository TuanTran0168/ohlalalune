package show

import (
	"errors"
	"maps"
	"slices"
	"time"
)

const (
	// MaximumWaiting keeps the wait of the last guest in line bearable.
	MaximumWaiting    = 10
	ShortestGuestSong = time.Minute
	LongestGuestSong  = 10 * time.Minute

	pauseBeforeGuestSong = 8 * time.Second
	guestSongID          = "guest-"
	guestPauseID         = "guest-pause-"
)

var (
	ErrQueueFull       = errors.New("too many songs are waiting already")
	ErrAlreadyWaiting  = errors.New("this song is waiting already")
	ErrSongLength      = errors.New("the song is too short or too long for the whole room")
	ErrNoRoomForSong   = errors.New("there is no hour left today in which this song fits")
	ErrNoSuchGuestSong = errors.New("this song is not waiting any more")
)

// GuestSong is a song that somebody in an always-open room asked for.
type GuestSong struct {
	RequestID     string
	PerformanceID string
	Performance   Performance // with its Duration
	// PromisedAt is when the guest was told to expect it. It is zero for a new wish.
	PromisedAt time.Time
}

func (song GuestSong) Check() error {
	if song.Performance.Duration < ShortestGuestSong || song.Performance.Duration > LongestGuestSong {
		return ErrSongLength
	}
	return nil
}

func (song GuestSong) segments() []Segment {
	return []Segment{
		{ID: guestPauseID + song.RequestID, Kind: SegmentInterlude, Duration: pauseBeforeGuestSong, RequestID: song.RequestID},
		{
			ID: guestSongID + song.RequestID, Kind: SegmentSong, Duration: song.Performance.Duration, RequestID: song.RequestID,
			PerformanceID: song.PerformanceID, StagingMode: song.Performance.PreferredStaging(""), Caption: RequestedSongCaption,
		},
	}
}

// PlannedGuestSong is a wish in the running order, on stage or still to come.
type PlannedGuestSong struct {
	GuestSong
	StartsAt time.Time
	EndsAt   time.Time
}

// GuestSongsAhead lists the wishes that are not over, in the order of singing.
// Every wish is heard in the first round after it was made: one that comes round
// again was heard already.
func (timeline Timeline) GuestSongsAhead(now time.Time) []PlannedGuestSong {
	if timeline.IsOver(now) || timeline.Resolve(now).Order[1] > 0 {
		return nil
	}
	var ahead []PlannedGuestSong
	for index, segment := range timeline.Segments {
		if segment.RequestID == "" || segment.Kind != SegmentSong {
			continue
		}
		sung := timeline.cueSegment(index, 0)
		if !now.Before(sung.EndsAt) {
			continue
		}
		performance := timeline.Performances[segment.PerformanceID]
		performance.Duration = segment.Duration
		ahead = append(ahead, PlannedGuestSong{
			GuestSong: GuestSong{RequestID: segment.RequestID, PerformanceID: segment.PerformanceID, Performance: performance, PromisedAt: sung.StartsAt},
			StartsAt:  sung.StartsAt, EndsAt: sung.EndsAt,
		})
	}
	return ahead
}

// WaitingGuestSongs are the wishes whose song has not begun.
func (timeline Timeline) WaitingGuestSongs(now time.Time) []GuestSong {
	var waiting []GuestSong
	for _, song := range timeline.GuestSongsAhead(now) {
		if now.Before(song.StartsAt) {
			waiting = append(waiting, song.GuestSong)
		}
	}
	return waiting
}

// SongOf returns a song of the room with its length, ready to be asked for.
func (timeline Timeline) SongOf(performanceID string) (Performance, bool) {
	performance, exists := timeline.Performances[performanceID]
	index := slices.IndexFunc(timeline.Segments, func(segment Segment) bool { return segment.PerformanceID == performanceID })
	if !exists || index < 0 {
		return Performance{}, false
	}
	performance.Duration = timeline.Segments[index].Duration
	return performance, true
}

// ServeGuests lays out the round anew: what is on stage goes on, then come the
// wishes, then the house goes on with its own round. Whatever happens to the
// wishes, this is the only function that places them.
func (timeline Timeline) ServeGuests(house Timeline, waiting []GuestSong, now time.Time) (Timeline, error) {
	if timeline.Mode != ModeLoop || house.Mode != ModeLoop {
		return timeline, ErrNotARoom
	}
	if timeline.Status != StatusScheduled {
		return timeline, ErrAlreadyOver
	}
	served := house
	served.Revision = timeline.Revision + 1
	opening := timeline.openingFor(house, waiting, now)
	waiting = slices.DeleteFunc(slices.Clone(waiting), func(song GuestSong) bool { return opening.plays(song.RequestID) })

	served.StartsAt = opening.startsAt
	served.DoorsOpenAt = minTime(timeline.DoorsOpenAt, served.StartsAt)
	if len(house.DayParts) > 0 {
		day, err := house.dayWithGuests(opening, waiting, served.Revision)
		if err != nil {
			return timeline, err
		}
		served.Segments, served.DayParts = day.segments, day.parts
	} else {
		served.Segments = slices.Clone(opening.segments)
		for _, song := range waiting {
			served.Segments = append(served.Segments, song.segments()...)
		}
		served.Segments = append(served.Segments, house.restAfter(timeline, opening)...)
		served.SceneryKeys = startWith(house.SceneryKeys, slices.Index(house.SceneryKeys, timeline.Resolve(now).SceneryKey))
	}
	house.recaption(served.Segments, len(opening.segments))

	served.Performances = maps.Clone(house.Performances)
	for _, segment := range opening.segments {
		if segment.PerformanceID != "" {
			served.Performances[segment.PerformanceID] = timeline.Performances[segment.PerformanceID]
		}
	}
	for _, song := range waiting {
		if _, isOfTheHouse := served.Performances[song.PerformanceID]; !isOfTheHouse {
			served.Performances[song.PerformanceID] = song.Performance
		}
	}
	served.recomputeOffsets()
	CastSingers(served.Segments, served.Performances)
	if len(opening.segments) > 0 && opening.segments[0].Kind == SegmentSong {
		// Whoever is singing finishes the song.
		served.Segments[0].Singer, served.Segments[0].Costume = opening.segments[0].Singer, opening.segments[0].Costume
	}
	return served, nil
}

// BackToHouse is the round as it was before anybody asked for a song. In a room
// that follows the hour it returns only when the house is at the same place.
func (timeline Timeline) BackToHouse(house Timeline, now time.Time) (back Timeline, isBack bool) {
	current := timeline.Resolve(now).Current
	if timeline.Status != StatusScheduled || len(timeline.WaitingGuestSongs(now)) > 0 {
		return timeline, false
	}
	index := house.indexOf(current.SegmentID)
	if index < 0 {
		return timeline, false
	}
	if len(house.DayParts) > 0 {
		if at := house.Resolve(now).Current; at.SegmentID != current.SegmentID || !at.StartsAt.Equal(current.StartsAt) {
			return timeline, false
		}
		back = house
		back.Revision = timeline.Revision + 1
		return back, true
	}
	back, err := timeline.ServeGuests(house, nil, now)
	return back, err == nil
}

// EndGuestSong brings the lights down on a wish that is being sung. What it
// returns is only good to be handed to ServeGuests.
func (timeline Timeline) EndGuestSong(requestID string, now time.Time) Timeline {
	index, position, isRunning := timeline.running(now)
	if !isRunning || timeline.Segments[index].RequestID != requestID || timeline.Segments[index].Kind != SegmentSong {
		return timeline
	}
	timeline.Segments = slices.Clone(timeline.Segments)
	segment := &timeline.Segments[index]
	segment.Duration = min(segment.Duration, position-segment.Offset+SkipFade)
	return timeline
}

// opening is what cannot be taken back any more: what is on stage, and in a
// pause also the song that was just announced.
type opening struct {
	startsAt time.Time
	segments []Segment
}

func (opening opening) length() time.Duration {
	length := time.Duration(0)
	for _, segment := range opening.segments {
		length += segment.Duration
	}
	return length
}

func (opening opening) plays(requestID string) bool {
	return slices.ContainsFunc(opening.segments, func(segment Segment) bool {
		return segment.RequestID == requestID && segment.Kind == SegmentSong
	})
}

func (opening opening) has(segmentID string) bool {
	return slices.ContainsFunc(opening.segments, func(segment Segment) bool { return segment.ID == segmentID })
}

// openingFor is empty when the house does not have the song on stage any more.
func (timeline Timeline) openingFor(house Timeline, waiting []GuestSong, now time.Time) opening {
	isWanted := func(segment Segment) bool {
		if segment.Kind != SegmentSong {
			return true
		}
		if segment.RequestID == "" {
			_, isOfTheHouse := house.Performances[segment.PerformanceID]
			return isOfTheHouse
		}
		return slices.ContainsFunc(waiting, func(song GuestSong) bool { return song.RequestID == segment.RequestID })
	}
	nothing := opening{startsAt: now.UTC().Truncate(time.Millisecond)}
	cue := timeline.Resolve(now)
	first := int(cue.Order[2])
	if first < 0 {
		return nothing
	}
	current := timeline.Segments[first]
	if current.RequestID == "" && !isWanted(current) {
		return nothing
	}
	kept := opening{startsAt: cue.Current.StartsAt, segments: []Segment{current}}
	for step := 1; kept.segments[len(kept.segments)-1].Kind != SegmentSong && step < len(timeline.Segments); step++ {
		next := timeline.Segments[(first+step)%len(timeline.Segments)]
		if !isWanted(next) {
			break
		}
		kept.segments = append(kept.segments, next)
	}
	return kept
}

// restAfter is the round of the house from where it was left.
func (house Timeline) restAfter(timeline Timeline, opening opening) []Segment {
	next := 0
	if index := house.lastOf(opening.segments); index >= 0 {
		next = index + 1
	} else if len(opening.segments) > 0 {
		// A guest's song is on stage: the house goes on with its first segment behind it.
		last := timeline.indexOf(opening.segments[len(opening.segments)-1].ID)
		for step := 1; step < len(timeline.Segments); step++ {
			segment := timeline.Segments[(last+step)%len(timeline.Segments)]
			if index := house.indexOf(segment.ID); index >= 0 {
				next = index
				break
			}
		}
	}
	rest := startWith(house.Segments, next%len(house.Segments))
	return slices.DeleteFunc(rest, func(segment Segment) bool { return opening.has(segment.ID) })
}

func (timeline Timeline) indexOf(segmentID string) int {
	return slices.IndexFunc(timeline.Segments, func(segment Segment) bool { return segment.ID == segmentID })
}

func (timeline Timeline) lastOf(segments []Segment) int {
	for _, segment := range slices.Backward(segments) {
		if index := timeline.indexOf(segment.ID); index >= 0 {
			return index
		}
	}
	return -1
}

// recaption lets the words after a song follow that song, wherever it went.
func (house Timeline) recaption(segments []Segment, from int) {
	wordsAfter := map[string]string{}
	for index, segment := range house.Segments {
		next := house.Segments[(index+1)%len(house.Segments)]
		if segment.Kind == SegmentSong && next.Kind == SegmentInterlude {
			wordsAfter[segment.ID] = next.Caption
		}
	}
	for index := max(1, from); index < len(segments); index++ {
		if before := segments[index-1]; segments[index].Kind == SegmentInterlude && before.Kind == SegmentSong {
			segments[index].Caption = wordsAfter[before.ID]
		}
	}
}
