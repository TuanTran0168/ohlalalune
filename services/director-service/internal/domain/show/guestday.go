package show

import (
	"fmt"
	"slices"
	"time"
)

const (
	// longestStretch is how much longer a pause may get to make a new wish fit. A
	// wish that needs more waits for the next part of the day.
	longestStretch = 30 * time.Second
	// nearTurns is how many songs after a wish may change because of it. Behind
	// them the day is the one of the house again.
	nearTurns      = 12
	closingPauseID = "closing-"
	againID        = "again-"
	waitID         = "wait-"
)

// guestDay is one day of a room whose music follows the hour, with the wishes of
// its guests in it. It is exactly as long as the day of the house.
type guestDay struct {
	segments []Segment
	parts    []DayPart
}

// turn is a song with the pause before it. Turns move as a whole.
type turn struct {
	start    time.Duration // since the opening began; it may be before that
	length   time.Duration
	segments []Segment
}

func (turn turn) end() time.Duration { return turn.start + turn.length }

func (turn turn) song() Segment { return turn.segments[len(turn.segments)-1] }

// again is the same turn under another name, for a day that has it twice.
func (turn turn) again() turn {
	turn.segments = slices.Clone(turn.segments)
	for index := range turn.segments {
		turn.segments[index].ID = againID + turn.segments[index].ID
	}
	return turn
}

// withoutRepeats takes out the song on stage where it would come next, and keeps
// it where it comes tomorrow.
func (opening opening) withoutRepeats(turns []turn, total time.Duration) []turn {
	var kept []turn
	for _, turn := range turns {
		switch {
		case !opening.has(turn.song().ID):
			kept = append(kept, turn)
		case turn.start > total/2:
			kept = append(kept, turn.again())
		}
	}
	return kept
}

// hours is what is left of a part of the day, and the same part tomorrow.
type hours struct {
	part       DayPart
	start, end time.Duration // since the opening began
}

// dayWithGuests gives the wishes the time of other songs of the same part, so
// that every later part begins when it always does.
func (house Timeline) dayWithGuests(opening opening, waiting []GuestSong, revision int64) (guestDay, error) {
	total := house.TotalDuration()
	position := opening.startsAt.Sub(house.StartsAt) % total
	if position < 0 {
		position += total
	}
	turns := opening.withoutRepeats(house.turnsFrom(position), total)
	rest := house.hoursFrom(position)
	waiting = slices.Clone(waiting)

	day := guestDay{segments: slices.Clone(opening.segments)}
	filled := opening.length()
	for index, hours := range rest {
		start := max(filled, hours.start)
		if start >= hours.end {
			if index == 0 {
				day.parts = append(day.parts, DayPart{Theme: hours.part.Theme, SceneryKey: hours.part.SceneryKey})
			}
			continue // what is on stage takes the whole rest of this part
		}
		closing := time.Duration(0)
		if index == len(rest)-1 && len(opening.segments) > 0 && opening.segments[0].Kind == SegmentSong {
			closing = min(pauseBeforeGuestSong, hours.end-start)
		}
		own := slices.DeleteFunc(slices.Clone(turns), func(turn turn) bool {
			return turn.end() <= start || turn.start >= hours.end || turn.end() > hours.end
		})
		stretch := stretch{start: start, end: hours.end, closing: closing, turns: own}
		if len(own) <= nearTurns { // or the gap is shared by so many pauses that nobody notices
			stretch.others = house.othersOf(hours.part, turns, position, append(slices.Clone(own), turn{segments: opening.segments}))
		}
		filling := stretch.fill(nil)
		for len(waiting) > 0 {
			next := append(slices.Clone(filling.guests), waiting[0])
			tried := stretch.fill(next)
			if !tried.holds(waiting[0], opening.startsAt.Add(hours.end)) {
				break
			}
			filling, waiting = tried, waiting[1:]
		}
		partStart := start
		if index == 0 {
			partStart = 0
		}
		day.parts = append(day.parts, DayPart{Offset: partStart, Theme: hours.part.Theme, SceneryKey: hours.part.SceneryKey})
		day.segments = append(day.segments, filling.segments(fmt.Sprintf("%d-%d", revision, index))...)
		filled = hours.end
	}
	if len(waiting) > 0 {
		return guestDay{}, ErrNoRoomForSong
	}
	return day, nil
}

// turnsFrom begins with the turn that is going on at this place of the round.
func (house Timeline) turnsFrom(position time.Duration) []turn {
	total := house.TotalDuration()
	lastSong := -1
	for index, segment := range house.Segments {
		if segment.Kind == SegmentSong {
			lastSong = index
		}
	}
	var turns []turn
	var gathered turn
	for step := range house.Segments {
		segment := house.Segments[(lastSong+1+step)%len(house.Segments)]
		if len(gathered.segments) == 0 {
			gathered.start = segment.Offset - position
		}
		gathered.segments = append(gathered.segments, segment)
		gathered.length += segment.Duration
		if segment.Kind != SegmentSong {
			continue
		}
		if gathered.end() <= 0 {
			gathered.start += total
		} else if gathered.start >= total {
			gathered.start -= total
		}
		turns = append(turns, gathered)
		gathered = turn{}
	}
	slices.SortFunc(turns, func(one, other turn) int { return int(one.start - other.start) })
	return turns
}

// hoursFrom begins with the part of this place of the round. What it had before
// comes last.
func (house Timeline) hoursFrom(position time.Duration) []hours {
	total := house.TotalDuration()
	parts := make([]DayPart, 0, len(house.DayParts))
	for index, part := range house.DayParts {
		before := house.DayParts[(index+len(house.DayParts)-1)%len(house.DayParts)]
		// A round that began in the middle of a part has that part at both ends.
		if len(house.DayParts) == 1 || part.Theme != before.Theme || part.SceneryKey != before.SceneryKey {
			parts = append(parts, part)
		}
	}
	if len(parts) < 2 {
		return []hours{{part: house.DayParts[0], end: total}}
	}
	current := len(parts) - 1
	for index, part := range parts {
		if part.Offset <= position {
			current = index
		}
	}
	rest, start := make([]hours, 0, len(parts)+1), time.Duration(0)
	for step := range parts {
		part, next := parts[(current+step)%len(parts)], parts[(current+step+1)%len(parts)]
		end := next.Offset - position
		if end <= 0 {
			end += total
		}
		rest = append(rest, hours{part, start, end})
		start = end
	}
	if start < total {
		rest = append(rest, hours{parts[current], start, total})
	}
	return rest
}

// stretch is time of one part of the day that can be planned.
type stretch struct {
	start, end time.Duration // since the opening began
	// closing is the pause at its end, before the opening comes round again.
	closing time.Duration
	turns   []turn
	// others belong to the same part at another hour. They close gaps.
	others []turn
}

// filling is how a stretch is spent, to the millisecond.
type filling struct {
	guests []GuestSong
	// near turns make room for the guests. Those behind them stay where they are.
	near, far []turn
	// spare goes into the pauses before the far turns. Below zero it is too much.
	spare   time.Duration
	closing time.Duration
}

func (stretch stretch) fill(guests []GuestSong) filling {
	for count := min(nearTurns, len(stretch.turns)); ; count = min(count+nearTurns, len(stretch.turns)) {
		filled := filling{guests: guests, near: stretch.turns[:count], far: stretch.turns[count:], closing: stretch.closing}
		until := stretch.end - stretch.closing
		if len(filled.far) > 0 {
			until, filled.closing = filled.far[0].start, stretch.end-filled.far[len(filled.far)-1].end()
		}
		filled.squeezeInto(until - stretch.start)
		filled.closeGap(stretch.others)
		if filled.spare >= 0 || len(filled.far) == 0 {
			return filled
		}
	}
}

// squeezeInto takes out songs of the house until everything fits, and as few as
// it can: first the one that leaves the smallest gap.
func (filling *filling) squeezeInto(length time.Duration) {
	filling.near, filling.spare = slices.Clone(filling.near), length
	for _, song := range filling.guests {
		filling.spare -= pauseBeforeGuestSong + song.Performance.Duration
	}
	for _, turn := range filling.near {
		filling.spare -= turn.length
	}
	for filling.spare < 0 && len(filling.near) > 0 {
		chosen := 0
		for index, turn := range filling.near {
			best := filling.near[chosen].length
			isEnough, wasEnough := turn.length >= -filling.spare, best >= -filling.spare
			if (isEnough && (!wasEnough || turn.length < best)) || (!isEnough && !wasEnough && turn.length > best) {
				chosen = index
			}
		}
		filling.spare += filling.near[chosen].length
		filling.near = slices.Delete(filling.near, chosen, chosen+1)
	}
}

// closeGap sings another song of the same part instead of a silence that is as
// long as a song.
func (filling *filling) closeGap(others []turn) {
	pauses := time.Duration(len(filling.guests) + len(filling.near))
	if filling.spare <= longestStretch*pauses {
		return
	}
	for _, turn := range slices.SortedStableFunc(slices.Values(others), func(one, other turn) int { return int(other.length - one.length) }) {
		if turn.length > filling.spare {
			continue
		}
		filling.near = append(filling.near, turn.again())
		filling.spare -= turn.length
	}
}

// othersOf are the turns of a part, without those that are heard anyway.
func (house Timeline) othersOf(part DayPart, turns []turn, position time.Duration, heard []turn) []turn {
	total := house.TotalDuration()
	return slices.DeleteFunc(slices.Clone(turns), func(other turn) bool {
		at, _ := house.dayPartAt((position + other.start + other.length/2 + total) % total)
		if at.Theme != part.Theme || at.SceneryKey != part.SceneryKey {
			return true
		}
		return slices.ContainsFunc(heard, func(turn turn) bool {
			return len(turn.segments) > 0 && turn.song().PerformanceID == other.song().PerformanceID
		})
	})
}

// holds tells whether the song, which was added last, may stay here. What a guest
// was promised is kept even when the pauses get long.
func (filling filling) holds(song GuestSong, until time.Time) bool {
	if filling.spare < 0 {
		return false
	}
	if !song.PromisedAt.IsZero() {
		return song.PromisedAt.Before(until)
	}
	return filling.spare <= longestStretch*time.Duration(len(filling.guests)+len(filling.near))
}

// segments are all of them in order. The name makes those that only wait unique.
func (filling filling) segments(name string) []Segment {
	var segments []Segment
	for _, song := range filling.guests {
		segments = append(segments, song.segments()...)
	}
	for _, turn := range filling.near {
		segments = append(segments, turn.segments...)
	}
	segments = stretchPauses(segments, filling.spare, waitID+name)
	for _, turn := range filling.far {
		segments = append(segments, turn.segments...)
	}
	if filling.closing > 0 {
		segments = append(segments, Segment{ID: closingPauseID + name, Kind: SegmentInterlude, Duration: filling.closing})
	}
	return segments
}

func stretchPauses(segments []Segment, spare time.Duration, waitID string) []Segment {
	var pauses []int
	for index, segment := range segments {
		if segment.Kind != SegmentSong {
			pauses = append(pauses, index)
		}
	}
	if spare <= 0 {
		return segments
	}
	if len(pauses) == 0 {
		return append(segments, Segment{ID: waitID, Kind: SegmentInterlude, Duration: spare})
	}
	each := (spare / time.Duration(len(pauses))).Truncate(time.Millisecond)
	for _, index := range pauses {
		segments[index].Duration += each
	}
	segments[pauses[0]].Duration += spare - each*time.Duration(len(pauses))
	return segments
}
