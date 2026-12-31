package show

import (
	"slices"
	"time"
)

// DayPart is a stretch of a round that lasts one day, with music, a name and a
// place of its own. It lasts until the next one begins.
type DayPart struct {
	Offset     time.Duration
	Theme      string
	SceneryKey string
}

// PartOfToday is a part at the hour when it begins.
type PartOfToday struct {
	DayPart
	StartsAt time.Time
}

func (timeline Timeline) dayPartAt(position time.Duration) (DayPart, bool) {
	for _, part := range slices.Backward(timeline.DayParts) {
		if part.Offset <= position {
			return part, true
		}
	}
	return DayPart{}, false
}

// Today names the part of this moment and the ones that follow within a day. It
// is empty in a room whose music does not follow the hour.
func (timeline Timeline) Today(now time.Time) []PartOfToday {
	parts := timeline.DayParts
	if last := len(parts) - 1; last > 0 && parts[0].Theme == parts[last].Theme && parts[0].SceneryKey == parts[last].SceneryKey {
		parts = parts[1:] // the round began in the middle of its last part
	}
	if len(parts) == 0 {
		return nil
	}
	today := make([]PartOfToday, len(parts))
	round := timeline.TotalDuration()
	for index, part := range parts {
		since := (now.Sub(timeline.StartsAt) - part.Offset) % round
		if since < 0 {
			since += round
		}
		today[index] = PartOfToday{part, now.Add(-since)}
	}
	slices.SortFunc(today, func(one, other PartOfToday) int { return one.StartsAt.Compare(other.StartsAt) })
	// All of them have begun. Only the latest is not over, the others come again.
	current := today[len(today)-1]
	for index := range today {
		today[index].StartsAt = today[index].StartsAt.Add(round)
	}
	return append([]PartOfToday{current}, today[:len(today)-1]...)
}
