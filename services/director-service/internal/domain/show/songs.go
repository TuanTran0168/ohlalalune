package show

import "time"

// MaximumFavourites is how many songs one guest keeps.
const MaximumFavourites = 100

// SongKeys names what everybody may know is played. An encore is not part of it
// until the room has asked for it.
func (timeline Timeline) SongKeys() []string {
	known, keys := map[string]bool{}, []string{}
	for _, segment := range timeline.Segments {
		performance, exists := timeline.Performances[segment.PerformanceID]
		if key := performance.Source.SongKey(); exists && !known[key] {
			known[key] = true
			keys = append(keys, key)
		}
	}
	return keys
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
