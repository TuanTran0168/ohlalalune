package show

import (
	"errors"
	"fmt"
	"maps"
	"slices"
	"time"
)

var ErrNotARoom = errors.New("only a room that is open around the clock can be changed like this")

// PlayOn replaces what an always-open room plays with the round of another
// timeline. When the song of this moment is part of it, that song goes on as if
// nothing had happened. Otherwise the new round begins now.
func (timeline Timeline) PlayOn(round Timeline, now time.Time) (Timeline, error) {
	if timeline.Mode != ModeLoop || round.Mode != ModeLoop {
		return timeline, ErrNotARoom
	}
	if timeline.Status != StatusScheduled {
		return timeline, ErrAlreadyOver
	}
	changed := timeline.copyForChange()
	changed.Title, changed.Scenes, changed.DayParts = round.Title, round.Scenes, round.DayParts
	changed.StartsAt = now.UTC().Truncate(time.Millisecond)

	cue := timeline.Resolve(now)
	changed.SceneryKeys = startWith(round.SceneryKeys, slices.Index(round.SceneryKeys, cue.SceneryKey))
	changed.Segments, changed.Performances = timeline.keepIdentifiers(round)
	playing := slices.IndexFunc(changed.Segments, func(segment Segment) bool {
		return segment.PerformanceID != "" && segment.PerformanceID == cue.Current.PerformanceID
	})
	if len(round.DayParts) > 0 {
		// A day cannot be turned: it was filled from the moment when it begins.
		changed.StartsAt = round.StartsAt
		if playing > 0 || !round.StartsAt.Equal(cue.Current.StartsAt) {
			playing = -1
		}
	}
	// Any other round is a circle: wherever it begins, the songs keep their distance.
	changed.Segments = startWith(changed.Segments, playing)
	for index := range changed.Segments {
		// A name used before would make a browser believe that nothing changed.
		changed.Segments[index].ID = fmt.Sprintf("r%d-%d", changed.Revision, index+1)
	}
	if playing >= 0 {
		current := &changed.Segments[0]
		current.ID, current.StagingMode, current.Singer = cue.Current.SegmentID, cue.Current.StagingMode, cue.Current.Singer
		changed.StartsAt = cue.Current.StartsAt
	}
	changed.DoorsOpenAt = minTime(timeline.DoorsOpenAt, changed.StartsAt)
	changed.recomputeOffsets()
	return changed, nil
}

// HasProgrammeOf tells whether both rooms play the same songs under the same
// names in the same places. In which order, and since when, does not matter.
func (timeline Timeline) HasProgrammeOf(other Timeline) bool {
	return maps.Equal(timeline.Scenes, other.Scenes) && maps.EqualFunc(timeline.songsAsListed(), other.songsAsListed(), func(one, another listedSong) bool {
		return one.songLabel == another.songLabel && slices.Equal(one.lighting, another.lighting)
	})
}

type songLabel struct {
	title, artist  string
	singer         Singer
	costume        string
	genre          Genre
	beatsPerMinute int
	duration       time.Duration
}

type listedSong struct {
	songLabel
	lighting []LightingCue
}

func (timeline Timeline) songsAsListed() map[Source]listedSong {
	songs := map[Source]listedSong{}
	for _, segment := range timeline.Segments {
		// A stored performance does not know how long it is; its segment does.
		if performance, isSong := timeline.Performances[segment.PerformanceID]; isSong {
			label := songLabel{performance.Title, performance.Artist, performance.Singer, performance.Costume, performance.Genre, performance.Tempo(), segment.Duration}
			songs[performance.Source] = listedSong{label, performance.Lighting}
		}
	}
	return songs
}

// keepIdentifiers gives songs that were in the room before the name they had.
func (timeline Timeline) keepIdentifiers(round Timeline) ([]Segment, map[string]Performance) {
	known := map[Source]string{}
	for identifier, performance := range timeline.Performances {
		known[performance.Source] = identifier
	}
	segments, performances := slices.Clone(round.Segments), maps.Clone(round.Performances)
	for index := range segments {
		identifier := segments[index].PerformanceID
		performance := round.Performances[identifier]
		if before, isKnown := known[performance.Source]; isKnown && identifier != "" {
			segments[index].PerformanceID = before
			delete(performances, identifier)
			performances[before] = performance
		}
	}
	return segments, performances
}

// startWith turns the circle; a negative index leaves it as it is.
func startWith[Item any](items []Item, index int) []Item {
	if index <= 0 {
		return slices.Clone(items)
	}
	return slices.Concat(items[index:], items[:index])
}

func minTime(one, other time.Time) time.Time {
	if one.Before(other) {
		return one
	}
	return other
}
