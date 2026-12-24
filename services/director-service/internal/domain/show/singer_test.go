package show

import (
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
	if singer, err := ParseSinger(""); err != nil || singer != SingerWoman {
		t.Errorf("got %q, %v", singer, err)
	}
	if _, err := ParseSinger("robot"); err == nil {
		t.Error("an unknown singer was accepted")
	}
}
