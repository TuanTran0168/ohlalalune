package show

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"testing"
	"time"
)

func wish(name string, length time.Duration) GuestSong {
	performance := Performance{Title: name, Source: Source{Kind: SourceYouTube, VideoID: "video-" + name}, Duration: length}
	return GuestSong{RequestID: name, PerformanceID: "performance-" + name, Performance: performance}
}

func serve(t *testing.T, timeline, house Timeline, waiting []GuestSong, now time.Time) Timeline {
	t.Helper()
	served, err := timeline.ServeGuests(house, waiting, now)
	if err != nil {
		t.Fatal(err)
	}
	assertContiguous(t, served)
	assertPlayable(t, served)
	return served
}

// assertPlayable finds what would stop a browser: a song nobody knows, or a name
// that two segments share.
func assertPlayable(t *testing.T, timeline Timeline) {
	t.Helper()
	names := map[string]bool{}
	for _, segment := range timeline.Segments {
		if names[segment.ID] {
			t.Fatalf("two segments are called %s", segment.ID)
		}
		names[segment.ID] = true
		if _, isKnown := timeline.Performances[segment.PerformanceID]; segment.Kind == SegmentSong && !isKnown {
			t.Fatalf("nobody knows the song of %s", segment.ID)
		}
		if segment.Duration <= 0 {
			t.Fatalf("%s lasts %v", segment.ID, segment.Duration)
		}
	}
}

func titlesFrom(timeline Timeline, now time.Time, count int) []string {
	var titles []string
	for position := now; len(titles) < count; {
		current := timeline.Resolve(position).Current
		if current.Kind == SegmentSong {
			titles = append(titles, timeline.Performances[current.PerformanceID].Title)
		}
		position = current.EndsAt
	}
	return titles
}

func TestWishesComeRightAfterTheSongOfThisMoment(t *testing.T) {
	house := room("", "one", "two", "three")
	now := startsAt.Add(house.TotalDuration() + house.Segments[3].Offset + time.Minute) // the second song, in the second round
	first := serve(t, house, house, []GuestSong{wish("x", 2*time.Minute)}, now)
	if before, after := house.Resolve(now), first.Resolve(now); after.Current != before.Current || after.SceneryKey != before.SceneryKey {
		t.Errorf("the room was at %+v and is at %+v", before, after)
	}
	later := now.Add(10 * time.Second)
	second := serve(t, first, house, append(first.WaitingGuestSongs(later), wish("y", 4*time.Minute)), later)
	if got, want := titlesFrom(second, later, 6), []string{"two", "x", "y", "three", "one", "two"}; !slices.Equal(got, want) {
		t.Errorf("the room plays %v, want %v", got, want)
	}
	if ahead := second.GuestSongsAhead(later); len(ahead) != 2 || ahead[0].StartsAt.Sub(later) > 3*time.Minute || ahead[1].Performance.Duration != 4*time.Minute {
		t.Errorf("the guests are told %+v", ahead)
	}
	if second.Revision != house.Revision+2 {
		t.Errorf("revision %d", second.Revision)
	}
}

func TestASongThatWasAnnouncedIsSungBeforeAnyWish(t *testing.T) {
	house := room("", "one", "two", "three")
	now := startsAt.Add(house.Segments[2].Offset + time.Second) // the pause before the second song
	served := serve(t, house, house, []GuestSong{wish("x", 2*time.Minute)}, now)
	if before, after := house.Resolve(now), served.Resolve(now); after.Current != before.Current || after.Next.SegmentID != before.Next.SegmentID {
		t.Errorf("the browsers prepared %+v and hear of %+v", before.Next, after.Next)
	}
	if got, want := titlesFrom(served, now, 3), []string{"two", "x", "three"}; !slices.Equal(got, want) {
		t.Errorf("the room plays %v, want %v", got, want)
	}
}

func TestAWishCanBeTakenBack(t *testing.T) {
	house := room("", "one", "two", "three")
	now := startsAt.Add(house.Segments[1].Offset + time.Minute)
	served := serve(t, house, house, []GuestSong{wish("x", 2*time.Minute), wish("y", 2*time.Minute)}, now)
	without := serve(t, served, house, served.WaitingGuestSongs(now)[1:], now)
	if got, want := titlesFrom(without, now, 3), []string{"one", "y", "two"}; !slices.Equal(got, want) {
		t.Errorf("the room plays %v, want %v", got, want)
	}
	// Even in the pause before it.
	pause := now.Add(2*time.Minute + 2*time.Second)
	if current := served.Resolve(pause).Current; current.Kind != SegmentInterlude {
		t.Fatalf("expected the pause, got %+v", current)
	}
	without = serve(t, served, house, served.WaitingGuestSongs(pause)[1:], pause)
	if got, want := titlesFrom(without, pause, 2), []string{"y", "two"}; !slices.Equal(got, want) {
		t.Errorf("the room plays %v, want %v", got, want)
	}
}

func TestTheStaffCanEndAWishThatIsBeingSung(t *testing.T) {
	house := room("", "one", "two", "three")
	now := startsAt.Add(house.Segments[1].Offset + time.Minute)
	served := serve(t, house, house, []GuestSong{wish("x", 5*time.Minute), wish("y", 2*time.Minute)}, now)
	during := served.GuestSongsAhead(now)[0].StartsAt.Add(20 * time.Second)
	ended := serve(t, served.EndGuestSong("x", during), house, served.WaitingGuestSongs(during), during)
	current := ended.Resolve(during).Current
	if current.SegmentID != "guest-x" || current.EndsAt.Sub(during) != SkipFade {
		t.Errorf("the song ends at %+v", current)
	}
	if got, want := titlesFrom(ended, during, 3), []string{"x", "y", "two"}; !slices.Equal(got, want) {
		t.Errorf("the room plays %v, want %v", got, want)
	}
	if untouched := served.EndGuestSong("y", during); !slices.Equal(untouched.Segments, served.Segments) {
		t.Error("only the song on stage can end")
	}
}

func TestAfterTheWishesTheHouseIsAsItWas(t *testing.T) {
	house := room("", "one", "two", "three")
	now := startsAt.Add(house.Segments[1].Offset + time.Minute)
	served := serve(t, house, house, []GuestSong{wish("x", 2*time.Minute)}, now)
	if _, isBack := served.BackToHouse(house, now); isBack {
		t.Error("a wish is still waiting")
	}
	sung := served.GuestSongsAhead(now)[0]
	if _, isBack := served.BackToHouse(house, sung.StartsAt.Add(time.Second)); isBack {
		t.Error("a wish is being sung")
	}
	after := sung.EndsAt.Add(time.Minute)
	back, isBack := served.BackToHouse(house, after)
	if !isBack || len(back.Segments) != len(house.Segments) {
		t.Fatalf("the round still has %d segments", len(back.Segments))
	}
	if back.Resolve(after).Current != served.Resolve(after).Current {
		t.Error("nobody may notice it")
	}
	if len(served.GuestSongsAhead(now.Add(served.TotalDuration()))) != 0 {
		t.Error("a wish that comes round again was heard already")
	}
}

func TestWordsStayBehindTheirSong(t *testing.T) {
	house := room("", "one", "two", "three")
	house.Segments[2].Caption = "after one"
	now := startsAt.Add(house.Segments[1].Offset + time.Minute)
	served := serve(t, house, house, []GuestSong{wish("x", 2*time.Minute)}, now)
	captions := []string{}
	for _, segment := range served.Segments[:4] {
		captions = append(captions, segment.Caption)
	}
	if want := []string{"", "after one", RequestedSongCaption, ""}; !slices.Equal(captions, want) {
		t.Errorf("the room reads %q, want %q", captions, want)
	}
}

func TestANewProgrammeKeepsTheWishes(t *testing.T) {
	house := room("", "one", "two", "three")
	now := startsAt.Add(house.Segments[1].Offset + time.Minute)
	served := serve(t, house, house, []GuestSong{wish("x", 5*time.Minute), wish("y", 2*time.Minute)}, now)
	during := served.GuestSongsAhead(now)[0].StartsAt.Add(20 * time.Second)
	round, err := served.PlayOn(room("new-", "four", "five"), during)
	if err != nil {
		t.Fatal(err)
	}
	changed := serve(t, served, round, served.WaitingGuestSongs(during), during)
	if changed.Resolve(during).Current != served.Resolve(during).Current {
		t.Error("the wish on stage was cut short")
	}
	if got, want := titlesFrom(changed, during, 4), []string{"x", "y", "four", "five"}; !slices.Equal(got, want) {
		t.Errorf("the room plays %v, want %v", got, want)
	}
}

// day is a round of 24 hours whose songs never have the same length.
func day(random *rand.Rand, hoursOfParts ...int) Timeline {
	house := room("")
	house.Segments, house.Performances = nil, map[string]Performance{}
	position := time.Duration(0)
	for part, length := range hoursOfParts {
		theme := fmt.Sprintf("theme-%d", part)
		if part == len(hoursOfParts)-1 && part > 0 {
			theme = "theme-0" // the day began in the middle of it
		}
		house.DayParts = append(house.DayParts, DayPart{Offset: position, Theme: theme, SceneryKey: "velvet_room"})
		end := position + time.Duration(length)*time.Hour
		for position < end {
			name := fmt.Sprintf("s%d", len(house.Segments))
			song, pause := time.Duration(120_000+random.IntN(200_000))*time.Millisecond, 8*time.Second
			if left := end - position - song - pause; left < 6*time.Minute {
				pause += left
			}
			house.Performances[name] = sung(name)
			house.Segments = append(house.Segments,
				Segment{ID: "pause-" + name, Kind: SegmentInterlude, Duration: pause},
				Segment{ID: name, Kind: SegmentSong, Duration: song, PerformanceID: name, StagingMode: StagingSingerSolo})
			position += song + pause
		}
	}
	LayOut(house.Segments)
	CastSingers(house.Segments, house.Performances)
	return house
}

func assertSameHours(t *testing.T, house, served Timeline, now time.Time) {
	t.Helper()
	if served.TotalDuration() != 24*time.Hour {
		t.Fatalf("the day lasts %v", served.TotalDuration())
	}
	wanted, got := house.Today(now), served.Today(now)
	if len(got) != len(wanted) {
		t.Fatalf("the day has the parts %+v, want %+v", got, wanted)
	}
	for index, part := range wanted[1:] {
		if other := got[index+1]; other.Theme != part.Theme || !other.StartsAt.Equal(part.StartsAt) {
			t.Fatalf("%s begins at %v, want %s at %v", other.Theme, other.StartsAt, part.Theme, part.StartsAt)
		}
	}
	if got[0].Theme != wanted[0].Theme {
		t.Fatalf("it is time for %s, want %s", got[0].Theme, wanted[0].Theme)
	}
}

func TestWishesNeverMoveThePartsOfTheDay(t *testing.T) {
	random := rand.New(rand.NewPCG(24, 7))
	for round := range 200 {
		house := day(random, [][]int{{24}, {3, 8, 1, 12}, {1, 1, 20, 2}}[round%3]...)
		now := startsAt.Add(time.Duration(random.Int64N(int64(72 * time.Hour)))).Truncate(time.Millisecond)
		timeline := house
		var promised []GuestSong
		for step := range 12 {
			waiting := timeline.WaitingGuestSongs(now)
			switch {
			case len(waiting) > 2 && random.IntN(4) == 0:
				waiting = slices.Delete(waiting, 1, 2)
			case len(waiting) < MaximumWaiting:
				waiting = append(waiting, wish(fmt.Sprintf("w%d", step), time.Minute+time.Duration(random.Int64N(int64(9*time.Minute)))))
			}
			before := timeline.Resolve(now).Current
			served := serve(t, timeline, house, waiting, now)
			if after := served.Resolve(now).Current; after != before {
				t.Fatalf("round %d: %+v became %+v", round, before, after)
			}
			assertSameHours(t, house, served, now)
			planned := served.WaitingGuestSongs(now)
			if !slices.EqualFunc(planned, waiting, func(one, other GuestSong) bool { return one.RequestID == other.RequestID }) {
				t.Fatalf("round %d: %d wishes went in, %d came out", round, len(waiting), len(planned))
			}
			timeline, promised = served, planned
			now = now.Add(time.Duration(random.Int64N(int64(6 * time.Minute)))).Truncate(time.Millisecond)
		}
		_ = promised
		// Long after the last wish, the day is the one of the house again.
		for range 500 {
			if back, isBack := timeline.BackToHouse(house, now); isBack {
				if back.Resolve(now).Current != timeline.Resolve(now).Current || !slices.Equal(back.Segments, house.Segments) {
					t.Fatal("the way back can be heard")
				}
				timeline = back
				break
			}
			now = now.Add(time.Minute)
		}
		if len(timeline.GuestSongsAhead(now)) != 0 || !slices.Equal(timeline.Segments, house.Segments) {
			t.Fatalf("round %d: the house never came back", round)
		}
	}
}

func TestAWishThatDoesNotFitWaitsForTheNextPart(t *testing.T) {
	house := day(rand.New(rand.NewPCG(1, 1)), 3, 8, 1, 12)
	now := startsAt.Add(3*time.Hour - 5*time.Minute)
	served := serve(t, house, house, []GuestSong{wish("long", 10*time.Minute)}, now)
	next := startsAt.Add(3 * time.Hour)
	if at := served.GuestSongsAhead(now)[0].StartsAt; at.Before(next) || at.Sub(next) > time.Minute {
		t.Errorf("the song comes at %v, the next part at %v", at, next)
	}
}

func TestOnlySongsOfAGoodLength(t *testing.T) {
	for length, want := range map[time.Duration]error{
		59 * time.Second: ErrSongLength, time.Minute: nil, 10 * time.Minute: nil, 10*time.Minute + time.Second: ErrSongLength,
	} {
		if err := wish("x", length).Check(); !errors.Is(err, want) {
			t.Errorf("%v: %v", length, err)
		}
	}
}
