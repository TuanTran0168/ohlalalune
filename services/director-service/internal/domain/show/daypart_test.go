package show

import (
	"testing"
	"time"
)

// clockRoom begins in the middle of the first part, which comes back at the end.
func clockRoom() Timeline {
	timeline := room("", "one", "two", "three")
	timeline.DayParts = []DayPart{
		{0, "Evening", "velvet_room"}, {timeline.Segments[2].Offset, "Late", "jazz_cellar"}, {timeline.Segments[4].Offset, "Evening", "velvet_room"},
	}
	return timeline
}

func TestTodayBeginsWithThePartOfThisMoment(t *testing.T) {
	timeline := clockRoom()
	round, late, evening := timeline.TotalDuration(), timeline.DayParts[1].Offset, timeline.DayParts[2].Offset
	for name, test := range map[string]struct {
		now          time.Duration
		themes       [2]string
		began, comes time.Duration
	}{
		"the rest of the first part": {time.Minute, [2]string{"Evening", "Late"}, evening - round, late},
		"the second part":            {late, [2]string{"Late", "Evening"}, late, evening},
		"the first part again":       {evening + time.Minute, [2]string{"Evening", "Late"}, evening, late + round},
		"a week later":               {7*round + late + time.Second, [2]string{"Late", "Evening"}, 7*round + late, 7*round + evening},
	} {
		today := timeline.Today(startsAt.Add(test.now))
		if len(today) != 2 || today[0].Theme != test.themes[0] || today[1].Theme != test.themes[1] ||
			!today[0].StartsAt.Equal(startsAt.Add(test.began)) || !today[1].StartsAt.Equal(startsAt.Add(test.comes)) {
			t.Errorf("%s: %+v", name, today)
		}
	}
	if today := room("", "one").Today(startsAt); today != nil {
		t.Errorf("a room without parts has %v", today)
	}
}

func TestADayIsNotTurnedWhenTheSongGoesOn(t *testing.T) {
	before := room("old-", "one", "two")
	now := startsAt.Add(before.Segments[3].Offset + 30*time.Second)
	round := clockRoom()
	round.StartsAt = before.Resolve(now).Current.StartsAt
	// The song of this moment opens the day.
	round.Segments = append(round.Segments[3:4:4], round.Segments[4:]...)
	LayOut(round.Segments)
	round.DayParts = []DayPart{{0, "Late", "jazz_cellar"}, {round.Segments[1].Offset, "Evening", "velvet_room"}}
	after, err := before.PlayOn(round, now)
	if err != nil {
		t.Fatal(err)
	}
	if old, cue := before.Resolve(now), after.Resolve(now); cue.Current != old.Current || cue.Theme != "Late" || cue.SceneryKey != "jazz_cellar" {
		t.Errorf("%+v became %+v", old, cue)
	}
	// Without that song the day begins when it was planned to.
	round.StartsAt = now
	after, err = before.PlayOn(round, now)
	if err != nil {
		t.Fatal(err)
	}
	if cue := after.Resolve(now); !cue.Current.StartsAt.Equal(now) || cue.Current.SegmentID == before.Resolve(now).Current.SegmentID {
		t.Errorf("%+v", cue)
	}
	if after, err = after.PlayOn(before, now); err != nil || len(after.DayParts) != 0 {
		t.Errorf("a room can stop following the hour: %v, %v", after.DayParts, err)
	}
}
