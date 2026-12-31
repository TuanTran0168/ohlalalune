package programme

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// DayPart is a stretch of every day with music of its own. It lasts until the
// next one begins.
type DayPart struct {
	StartsAt   time.Duration // since midnight where the house is
	Theme      string
	Genres     []show.Genre
	SceneryKey string
}

// DaySong is a song of a room whose music follows the hour.
type DaySong struct {
	Key          string
	StagingMode  show.StagingMode
	CaptionAfter string
}

// PlannedDayPart begins with a segment of the running order.
type PlannedDayPart struct {
	FirstSegment int
	Theme        string
	SceneryKey   string
}

const (
	day             = 24 * time.Hour
	maximumDayParts = 8
	longestTheme    = 60
	// Shorter than this, a part could end before its songs were heard.
	shortestDayPart = time.Hour
	// A day is sent as one message, and Kafka takes less than a megabyte.
	maximumSongsPerDay        = 1000
	hourSeedStream     uint64 = 7
)

// houseZone has no summer time, so 24 hours are always exactly one day.
var houseZone = time.FixedZone("Asia/Ho_Chi_Minh", int((7 * time.Hour).Seconds()))

// ByHour fills one whole day, from StartsAt until the same moment tomorrow. The
// round then meets every hour of every day with the same music, and nobody has
// to be there to change it. The opening song, if any, is already being played.
func (plan Programme) ByHour(parts []DayPart, songs []DaySong, openingKey string) (Programme, error) {
	parts = slices.SortedFunc(slices.Values(parts), func(one, other DayPart) int { return int(one.StartsAt - other.StartsAt) })
	if err := checkDay(parts); err != nil {
		return plan, err
	}
	plan.StartsAt = plan.StartsAt.Truncate(time.Millisecond)
	filler := newDayFiller(plan, songs)
	if err := filler.openWith(openingKey); err != nil {
		return plan, err
	}
	for _, stretch := range stretchesOf(parts, plan.StartsAt) {
		if err := filler.fill(stretch); err != nil {
			return plan, err
		}
	}
	return filler.finish(plan)
}

func checkDay(parts []DayPart) error {
	if len(parts) == 0 || len(parts) > maximumDayParts {
		return fmt.Errorf("a day has 1 to %d parts", maximumDayParts)
	}
	for index, part := range parts {
		next := parts[(index+1)%len(parts)].StartsAt
		if index == len(parts)-1 {
			next += day
		}
		switch {
		case part.StartsAt < 0 || part.StartsAt >= day:
			return errors.New("a part begins at an hour of the day")
		case next-part.StartsAt < shortestDayPart:
			return fmt.Errorf("a part lasts at least %v", shortestDayPart)
		case strings.TrimSpace(part.Theme) == "" || utf8.RuneCountInString(part.Theme) > longestTheme:
			return errors.New("the name of a part is missing or too long")
		case len(part.Genres) == 0:
			return fmt.Errorf("part %q needs a kind of music", part.Theme)
		}
		for _, genre := range part.Genres {
			if err := genre.Check(); err != nil {
				return err
			}
		}
	}
	return nil
}

// stretch is what is left of a part in the day that begins now.
type stretch struct {
	DayPart
	until  time.Duration // since the beginning of the round
	isLast bool
}

// stretchesOf begins with the part of this moment. Unless that one begins just
// now, its earlier hours come last: tomorrow.
func stretchesOf(parts []DayPart, startsAt time.Time) []stretch {
	local := startsAt.In(houseZone)
	midnight := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, houseZone)
	sinceMidnight := local.Sub(midnight)
	if len(parts) == 1 {
		return []stretch{{parts[0], day, true}}
	}
	current := len(parts) - 1 // the last part of yesterday, until the first one begins
	for index, part := range parts {
		if part.StartsAt <= sinceMidnight {
			current = index
		}
	}
	stretches := make([]stretch, 0, len(parts)+1)
	for index := range len(parts) {
		part, next := parts[(current+index)%len(parts)], parts[(current+index+1)%len(parts)]
		until := (next.StartsAt - sinceMidnight + day) % day
		if until == 0 {
			return append(stretches, stretch{part, day, true})
		}
		stretches = append(stretches, stretch{part, until, false})
	}
	return append(stretches, stretch{parts[current], day, true})
}

type dayFiller struct {
	random    *rand.Rand
	songs     []DaySong
	performed []PlannedPerformance // by song
	order     []PlannedSegment
	parts     []PlannedDayPart
	position  time.Duration
	played    []int // songs, in the order in which they are heard
	// pauses of the part that was filled last, as places in the order.
	pauses     []int
	hasOpening bool
}

func newDayFiller(plan Programme, songs []DaySong) *dayFiller {
	filler := &dayFiller{random: rand.New(rand.NewPCG(uint64(plan.Seed), hourSeedStream)), songs: songs}
	for _, song := range songs {
		index := slices.IndexFunc(plan.Performances, func(planned PlannedPerformance) bool { return planned.Key == song.Key })
		filler.performed = append(filler.performed, plan.Performances[index])
	}
	return filler
}

func (filler *dayFiller) openWith(key string) error {
	if key == "" {
		return nil
	}
	index := slices.IndexFunc(filler.songs, func(song DaySong) bool { return song.Key == key })
	if index < 0 {
		return fmt.Errorf("the opening song %q is not in the room", key)
	}
	filler.hasOpening = true
	filler.sing(index)
	return nil
}

func (filler *dayFiller) sing(song int) {
	chosen := filler.songs[song]
	filler.order = append(filler.order, PlannedSegment{Kind: show.SegmentSong, SongKey: chosen.Key, StagingMode: chosen.StagingMode})
	filler.played = append(filler.played, song)
	filler.position += filler.lengthOf(song)
}

func (filler *dayFiller) lengthOf(song int) time.Duration { return filler.performed[song].Duration }

func (filler *dayFiller) pause() {
	caption := ""
	if len(filler.played) > 0 {
		caption = filler.songs[filler.played[len(filler.played)-1]].CaptionAfter
	}
	filler.pauses = append(filler.pauses, len(filler.order))
	filler.order = append(filler.order, PlannedSegment{Kind: show.SegmentInterlude, Duration: roomPause, Caption: caption})
	filler.position += roomPause
}

// fill sings until nothing fits any more. A stretch that is too short for any
// song leaves its time to the next one.
func (filler *dayFiller) fill(stretch stretch) error {
	isHead := filler.hasOpening && len(filler.parts) == 0
	if isHead { // the song that is being played belongs to the part of this moment
		filler.parts = append(filler.parts, PlannedDayPart{0, stretch.Theme, stretch.SceneryKey})
	}
	suitable := []int{}
	for index, planned := range filler.performed {
		if slices.Contains(stretch.Genres, planned.Genre) {
			suitable = append(suitable, index)
		}
	}
	if len(suitable) == 0 {
		return fmt.Errorf("no song of the room suits part %q", stretch.Theme)
	}
	end := stretch.until
	if stretch.isLast && filler.hasOpening {
		end -= roomPause // before the opening song comes round again
	}
	chosen := filler.choose(suitable, end-filler.position)
	if len(chosen) == 0 {
		return nil
	}
	if !isHead {
		filler.parts = append(filler.parts, PlannedDayPart{len(filler.order), stretch.Theme, stretch.SceneryKey})
	}
	filler.pauses = nil
	for _, song := range chosen {
		filler.pause()
		filler.sing(song)
	}
	filler.waitUntil(end)
	return nil
}

// choose keeps the order of a music room, and closes the gap that is left at the
// end with the longest songs that still fit and were not heard just now.
func (filler *dayFiller) choose(suitable []int, space time.Duration) []int {
	pass, artists := time.Duration(0), make([]string, len(suitable))
	for index, song := range suitable {
		pass += filler.lengthOf(song) + roomPause
		artists[index] = filler.performed[song].Artist
	}
	chosen, heard := []int{}, slices.Clone(filler.played)
	take := func(song int) bool {
		length := filler.lengthOf(song) + roomPause
		if length > space {
			return false
		}
		space -= length
		chosen, heard = append(chosen, song), append(heard, song)
		return true
	}
	for _, index := range arrange(artists, max(1, int(space/pass)+1), filler.random) {
		song := suitable[index]
		if len(suitable) > 1 && len(heard) > 0 && heard[len(heard)-1] == song {
			continue
		}
		if !take(song) {
			break
		}
	}
	longestFirst := slices.SortedStableFunc(slices.Values(suitable), func(one, other int) int { return int(filler.lengthOf(other) - filler.lengthOf(one)) })
	for {
		recent := heard[max(0, len(heard)-len(suitable)/2):]
		if !slices.ContainsFunc(longestFirst, func(song int) bool { return !slices.Contains(recent, song) && take(song) }) {
			return chosen
		}
	}
}

// waitUntil makes the pauses of the last part a little longer, so that the next
// part begins on time and no song is cut short.
func (filler *dayFiller) waitUntil(end time.Duration) {
	spare := end - filler.position
	if spare <= 0 || len(filler.pauses) == 0 {
		return
	}
	each := (spare / time.Duration(len(filler.pauses))).Truncate(time.Millisecond)
	for _, index := range filler.pauses {
		filler.order[index].Duration += each
	}
	filler.order[filler.pauses[0]].Duration += spare - each*time.Duration(len(filler.pauses))
	filler.position = end
}

func (filler *dayFiller) finish(plan Programme) (Programme, error) {
	if len(filler.played) > maximumSongsPerDay {
		return plan, fmt.Errorf("the songs are so short that a day has more than %d of them", maximumSongsPerDay)
	}
	if filler.hasOpening {
		filler.waitUntil(day - roomPause)
		filler.pauses = nil
		filler.pause()
	}
	filler.waitUntil(day)
	if filler.order[0].Kind == show.SegmentInterlude { // it follows the last song of the day before
		filler.order[0].Caption = filler.songs[filler.played[len(filler.played)-1]].CaptionAfter
	}
	plan.RunningOrder, plan.DayParts, plan.SceneryKeys = filler.order, filler.parts, nil
	for _, part := range filler.parts {
		if !slices.Contains(plan.SceneryKeys, part.SceneryKey) {
			plan.SceneryKeys = append(plan.SceneryKeys, part.SceneryKey)
		}
	}
	return plan, nil
}
