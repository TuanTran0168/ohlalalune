package show

import "time"

const (
	// SetListEarlier answers "what was that song?" for somebody who looked up late.
	SetListEarlier = 6
	// SetListLater is about half an hour of music.
	SetListLater = 8
)

// ListedSong is one line of the set list, at the hour when it is sung.
type ListedSong struct {
	PerformanceID string
	Performance   Performance
	StartsAt      time.Time
	EndsAt        time.Time
	// IsOpenToRequests hides the rest: the room has not chosen the song yet.
	IsOpenToRequests bool
}

// SetList names the songs around this moment in the order they are sung. A music
// room goes round, so there it reaches into the rounds before and after, but never
// so far ahead that a song comes twice. An encore is not told before it is sung.
func (timeline Timeline) SetList(now time.Time) []ListedSong {
	var songs []int
	for index, segment := range timeline.Segments {
		if segment.Kind == SegmentSong {
			songs = append(songs, index)
		}
	}
	if len(songs) == 0 || timeline.Status == StatusCancelled {
		return nil
	}

	round := int64(0)
	if timeline.Mode == ModeLoop && now.After(timeline.StartsAt) {
		round = int64(now.Sub(timeline.StartsAt) / timeline.TotalDuration())
	}
	// Counted from the first song that was ever sung here.
	count := len(songs)
	upcoming := int(round) * count
	for _, index := range songs {
		if now.Before(timeline.cueSegment(index, round).EndsAt) {
			break
		}
		upcoming++
	}
	first, behindLast := max(0, upcoming-SetListEarlier), upcoming+1+SetListLater
	if timeline.Mode == ModeLoop {
		behindLast = min(behindLast, upcoming+count)
	} else {
		behindLast = min(behindLast, count)
	}

	listed := make([]ListedSong, 0, behindLast-first)
	for number := first; number < behindLast; number++ {
		listed = append(listed, timeline.listSong(timeline.cueSegment(songs[number%count], int64(number/count)), songs[number%count], now))
	}
	return listed
}

func (timeline Timeline) listSong(sung CueSegment, index int, now time.Time) ListedSong {
	listed := ListedSong{StartsAt: sung.StartsAt, EndsAt: sung.EndsAt}
	if timeline.Segments[index].IsRequestSlot && now.Before(sung.StartsAt.Add(-RequestLockLead)) {
		listed.IsOpenToRequests = true
		return listed
	}
	listed.PerformanceID, listed.Performance = sung.PerformanceID, timeline.Performances[sung.PerformanceID]
	return listed
}
