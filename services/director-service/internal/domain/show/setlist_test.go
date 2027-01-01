package show

import (
	"slices"
	"testing"
	"time"
)

func namesOf(listed []ListedSong) []string {
	names := make([]string, len(listed))
	for index, song := range listed {
		names[index] = song.Performance.Title
	}
	return names
}

func TestTheSetListOfARoomGoesRound(t *testing.T) {
	music := room("", "one", "two", "three")
	round, second := music.TotalDuration(), music.Segments[3]
	inSecondSong := startsAt.Add(second.Offset + 30*time.Second)
	for name, test := range map[string]struct {
		now      time.Time
		expected []string
	}{
		"nothing was sung before the first song": {startsAt, []string{"one", "two", "three"}},
		"in the first round":                     {inSecondSong, []string{"one", "two", "three", "one"}},
		"in the second round":                    {inSecondSong.Add(round), []string{"one", "two", "three", "one", "two", "three", "one"}},
		"after many rounds":                      {inSecondSong.Add(9 * round), []string{"two", "three", "one", "two", "three", "one", "two", "three", "one"}},
	} {
		if names := namesOf(music.SetList(test.now)); !slices.Equal(names, test.expected) {
			t.Errorf("%s: %v", name, names)
		}
	}
	listed := music.SetList(inSecondSong.Add(9 * round))
	onStage := listed[SetListEarlier]
	if !onStage.StartsAt.Equal(startsAt.Add(9*round+second.Offset)) || onStage.EndsAt.Sub(onStage.StartsAt) != second.Duration {
		t.Errorf("the song on stage is listed from %v to %v", onStage.StartsAt, onStage.EndsAt)
	}
	for index := range listed[1:] {
		if listed[index+1].StartsAt.Before(listed[index].EndsAt) {
			t.Errorf("song %d begins before the one in front of it is over", index+1)
		}
	}
	music.Status = StatusCancelled
	if music.SetList(startsAt) != nil {
		t.Error("the room is closed")
	}
}

func TestTheSetListKeepsASlotOpenUntilTheSongIsKnown(t *testing.T) {
	timeline := evening()
	slotAt := timeline.segmentStart(3)
	open := timeline.SetList(startsAt.Add(-time.Hour))
	if len(open) != 2 || open[0].PerformanceID != "first" || !open[1].IsOpenToRequests || open[1].Performance.Title != "" || open[1].PerformanceID != "" {
		t.Errorf("%+v", open)
	}
	locked := timeline.SetList(slotAt.Add(-RequestLockLead))
	if locked[1].IsOpenToRequests || locked[1].PerformanceID != "default" {
		t.Errorf("%+v", locked[1])
	}
	if after := timeline.SetList(startsAt.Add(24 * time.Hour)); len(after) != 2 {
		t.Errorf("what was sung is still known afterwards: %v", namesOf(after))
	}
}

func TestTheSetListKeepsTheEncoreSecret(t *testing.T) {
	timeline, goodbyeAt := eveningWithEncore()
	before := len(timeline.SetList(goodbyeAt))
	changed, err := timeline.AddEncore(encore(), goodbyeAt)
	if err != nil {
		t.Fatal(err)
	}
	after := changed.SetList(goodbyeAt)
	if len(after) != before+1 || after[before].PerformanceID != "encore" {
		t.Errorf("%v", namesOf(after))
	}
}
