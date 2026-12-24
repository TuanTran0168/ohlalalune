package show

import (
	"errors"
	"testing"
	"time"
)

func sung(address string) Performance {
	return Performance{Title: address, Duration: 3 * time.Minute, Source: Source{Kind: SourceLicensedAudio, URL: "/media/" + address}}
}

// room plays the songs in this order, with a pause before each of them. The
// identifiers of the songs begin with the prefix, as if they were made anew.
func room(prefix string, songs ...string) Timeline {
	timeline := Timeline{
		ShowID: "room", Revision: 1, Status: StatusScheduled, Mode: ModeLoop, SceneryKeys: []string{"velvet_room", "jazz_cellar"},
		DoorsOpenAt: startsAt, StartsAt: startsAt, Performances: map[string]Performance{},
	}
	for index, address := range songs {
		identifier := prefix + address
		timeline.Performances[identifier] = sung(address)
		timeline.Segments = append(timeline.Segments,
			Segment{ID: prefix + "pause" + string(rune('a'+index)), Kind: SegmentInterlude, Duration: 8 * time.Second},
			Segment{ID: prefix + "song" + string(rune('a'+index)), Kind: SegmentSong, Duration: 3 * time.Minute, PerformanceID: identifier, StagingMode: StagingSingerSolo})
	}
	LayOut(timeline.Segments)
	CastSingers(timeline.Segments, timeline.Performances)
	return timeline
}

func TestTheSongOfThisMomentGoesOn(t *testing.T) {
	before := room("old-", "one", "two", "three")
	// The second round, half a minute into the second song.
	now := startsAt.Add(before.TotalDuration() + before.Segments[3].Offset + 30*time.Second)
	after, err := before.PlayOn(room("new-", "four", "three", "two", "five"), now)
	if err != nil {
		t.Fatal(err)
	}
	assertContiguous(t, after)
	old, current := before.Resolve(now), after.Resolve(now)
	if current.Current != old.Current || current.SceneryKey != old.SceneryKey {
		t.Errorf("the room was at %+v in %s and is at %+v in %s", old.Current, old.SceneryKey, current.Current, current.SceneryKey)
	}
	if current.Order[0] <= old.Order[0] {
		t.Errorf("%v must replace %v", current.Order, old.Order)
	}
	titles, position := []string{}, now
	for range 4 {
		cue := after.Resolve(position)
		titles = append(titles, after.Performances[cue.Current.PerformanceID].Title)
		position = after.Resolve(cue.Current.EndsAt).Current.EndsAt // over the pause
	}
	if want := [4]string{"two", "five", "four", "three"}; [4]string(titles) != want {
		t.Errorf("the room plays %v, want %v", titles, want)
	}
	if len(after.Performances) != 4 || after.Performances["old-three"].Title != "three" || after.Performances["new-five"].Title != "five" {
		t.Errorf("songs that stay keep their names: %v", after.Performances)
	}
	known := map[string]bool{}
	for _, segment := range before.Segments {
		known[segment.ID] = segment.ID != old.Current.SegmentID
	}
	for _, segment := range after.Segments {
		if known[segment.ID] {
			t.Errorf("the name %s was used before", segment.ID)
		}
		known[segment.ID] = true
	}
}

func TestARoomBeginsAnewWhenItsSongIsTakenAway(t *testing.T) {
	before := room("old-", "one", "two")
	for name, now := range map[string]time.Time{
		"during the song that goes": startsAt.Add(before.Segments[1].Offset + time.Minute),
		"during a pause":            startsAt.Add(time.Second),
	} {
		after, err := before.PlayOn(room("new-", "two", "three"), now)
		if err != nil {
			t.Fatal(err)
		}
		cue := after.Resolve(now)
		if cue.Current.Kind != SegmentInterlude || !cue.Current.StartsAt.Equal(now) || cue.Next.PerformanceID != "old-two" {
			t.Errorf("%s: %+v, then %+v", name, cue.Current, cue.Next)
		}
	}
}

func TestOnlyAnOpenRoomCanPlayOn(t *testing.T) {
	round := room("new-", "one")
	if _, err := evening().PlayOn(round, startsAt); !errors.Is(err, ErrNotARoom) {
		t.Errorf("an evening: %v", err)
	}
	closed, err := round.Cancel()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := closed.PlayOn(round, startsAt); !errors.Is(err, ErrAlreadyOver) {
		t.Errorf("a closed room: %v", err)
	}
}
