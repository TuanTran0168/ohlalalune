package show

import (
	"slices"
	"time"
)

// MaximumFavourites is how many songs one guest keeps.
const MaximumFavourites = 100

// KnownSong is a song and what the house calls it.
type KnownSong struct {
	Key    string
	Title  string
	Artist string
}

// KnownSongs names what everybody may know is played. An encore is not part of it
// until the room has asked for it.
func (timeline Timeline) KnownSongs() []KnownSong {
	known, songs := map[string]bool{}, []KnownSong{}
	for _, segment := range timeline.Segments {
		performance, exists := timeline.Performances[segment.PerformanceID]
		if key := performance.Source.SongKey(); exists && !known[key] {
			known[key] = true
			songs = append(songs, KnownSong{key, performance.Title, performance.Artist})
		}
	}
	return songs
}

// NextHearing is when a guest can hear the song next. It is in the past while
// the song is on stage. Nobody comes to an evening for the third song only, so
// before the first one it is the hour the evening begins.
func (timeline Timeline) NextHearing(songKey string, now time.Time) (at time.Time, isPlayed bool) {
	if timeline.IsOver(now) {
		return time.Time{}, false
	}
	round, total := int64(0), timeline.TotalDuration()
	if timeline.Mode == ModeLoop && total > 0 && now.After(timeline.StartsAt) {
		round = int64(now.Sub(timeline.StartsAt) / total)
	}
	for index, segment := range timeline.Segments {
		performance, exists := timeline.Performances[segment.PerformanceID]
		if !exists || performance.Source.SongKey() != songKey {
			continue
		}
		if timeline.Mode == ModeOnce && now.Before(timeline.StartsAt) {
			return timeline.StartsAt, true
		}
		played := timeline.cueSegment(index, round)
		if !now.Before(played.EndsAt) {
			if timeline.Mode == ModeOnce {
				continue
			}
			played = timeline.cueSegment(index, round+1)
		}
		if !isPlayed || played.StartsAt.Before(at) {
			at, isPlayed = played.StartsAt, true
		}
	}
	return at, isPlayed
}

// Genres are the kinds of music of the show, or of this part of the day in a
// room whose music follows the hour. What is sung most comes first, and kinds
// sung equally often keep the order in which they are offered.
func (timeline Timeline) Genres(now time.Time) []Genre {
	isSungNow := func(Segment) bool { return true }
	if today := timeline.Today(now); len(today) > 0 {
		isSungNow = func(segment Segment) bool {
			part, _ := timeline.dayPartAt(segment.Offset)
			return part.Theme == today[0].Theme && part.SceneryKey == today[0].SceneryKey
		}
	}
	sung := map[Genre]int{}
	for _, segment := range timeline.Segments {
		if segment.Kind == SegmentSong && !segment.IsRequestSlot && isSungNow(segment) {
			sung[timeline.Performances[segment.PerformanceID].KindOfMusic()]++
		}
	}
	genres := slices.DeleteFunc(slices.Clone(Genres), func(genre Genre) bool { return sung[genre] == 0 })
	slices.SortStableFunc(genres, func(one, other Genre) int { return sung[other] - sung[one] })
	return genres
}
