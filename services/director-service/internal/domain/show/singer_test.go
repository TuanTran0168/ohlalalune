package show

import (
	"fmt"
	"slices"
	"testing"
	"time"
)

func singersOf(timeline Timeline) []Singer {
	singers := make([]Singer, len(timeline.Segments))
	for index, segment := range timeline.Segments {
		singers[index] = segment.Singer
	}
	return singers
}

func TestTheNextSingerIsOnStageBeforeTheSong(t *testing.T) {
	timeline := evening()
	duet := song("default", 180*time.Second)
	duet.Singer = SingerMan
	timeline.Performances["default"] = duet
	CastSingers(timeline.Segments, timeline.Performances)
	if got, expected := singersOf(timeline), []Singer{SingerWoman, SingerWoman, SingerMan, SingerMan, SingerMan}; !slices.Equal(got, expected) {
		t.Fatalf("got %v, expected %v", got, expected)
	}

	changed, err := timeline.FillRequestSlot("s4", "asked", song("asked", time.Minute), startsAt)
	if err != nil {
		t.Fatal(err)
	}
	if got := singersOf(changed); slices.Contains(got, SingerMan) {
		t.Fatalf("the requested song has another singer, but the stage has %v", got)
	}
}

func TestOnlySingersOfTheHouseAreAccepted(t *testing.T) {
	if singer, err := (Performance{Singer: SingerManSilver, Genre: GenreFolk}).CastSinger(); err != nil || singer != SingerManSilver {
		t.Errorf("the choice of a person was not kept: %q, %v", singer, err)
	}
	if _, err := (Performance{Singer: "robot"}).CastSinger(); err == nil {
		t.Error("an unknown singer was accepted")
	}
}

func TestTheHouseChoosesAVoiceThatSuitsTheSong(t *testing.T) {
	for _, genre := range append([]Genre{""}, Genres...) {
		suitable := repertoires[genre]
		if genre == "" {
			suitable = Singers
		} else if len(suitable) == 0 {
			t.Errorf("nobody sings %s", genre)
		}
		heard := map[Singer]bool{}
		for song := range 200 {
			performance := Performance{Title: fmt.Sprintf("song %d", song), Genre: genre}
			singer, err := performance.CastSinger()
			again, _ := performance.CastSinger()
			if err != nil || singer != again || !slices.Contains(suitable, singer) {
				t.Fatalf("%s: %q, then %q, %v", genre, singer, again, err)
			}
			heard[singer] = true
		}
		if len(heard) != len(suitable) {
			t.Errorf("%s: only %d of %d voices are heard", genre, len(heard), len(suitable))
		}
	}
}

func TestEverySingerHasMusicToSing(t *testing.T) {
	for _, singer := range Singers {
		if !slices.ContainsFunc(Genres, func(genre Genre) bool { return slices.Contains(repertoires[genre], singer) }) {
			t.Errorf("%s is never chosen", singer)
		}
	}
}
