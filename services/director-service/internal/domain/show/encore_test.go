package show

import (
	"errors"
	"testing"
	"time"
)

func eveningWithEncore() (timeline Timeline, goodbyeAt time.Time) {
	timeline = evening()
	last := &timeline.Segments[len(timeline.Segments)-1]
	last.Duration, last.EncoreShare, last.Caption, last.Singer = EncoreListen, EncoreShare, "Good night", SingerWoman
	return timeline, startsAt.Add(last.Offset)
}

func encore() Encore {
	performance := song("one more", 90*time.Second)
	performance.Singer = SingerMan
	return Encore{PerformanceID: "encore", Performance: performance, StagingMode: StagingBigScreen}
}

func TestTheSingerComesBackOnce(t *testing.T) {
	timeline, goodbyeAt := eveningWithEncore()
	now := goodbyeAt.Add(10 * time.Second)
	changed, err := timeline.AddEncore(encore(), now)
	if err != nil {
		t.Fatal(err)
	}
	assertContiguous(t, changed)
	if len(timeline.Segments) != 5 || len(timeline.Performances) != 2 || changed.Revision != 2 {
		t.Fatal("a change must be a new revision and leave the original alone")
	}
	for after, expected := range map[time.Duration]CueSegment{
		0:                              {Kind: SegmentFinale, Singer: SingerWoman, Caption: "Good night"},
		SkipFade:                       {Kind: SegmentWalkOn, Singer: SingerMan, Caption: encoreCaption},
		SkipFade + encoreWalkOn:        {Kind: SegmentSong, Singer: SingerMan, PerformanceID: "encore", StagingMode: StagingBigScreen},
		SkipFade + encoreWalkOn + 90e9: {Kind: SegmentFinale, Singer: SingerMan, Caption: "Good night"},
	} {
		got := changed.Resolve(now.Add(after)).Current
		got.SegmentID, got.StartsAt, got.EndsAt = "", time.Time{}, time.Time{}
		if got != expected {
			t.Errorf("after %v: %+v", after, got)
		}
	}
	if _, err := changed.AddEncore(encore(), changed.EndsAt().Add(-10*time.Second)); !errors.Is(err, ErrNoEncore) {
		t.Errorf("a second encore: %v", err)
	}
}

func TestWhenNobodyCanAskForMore(t *testing.T) {
	timeline, goodbyeAt := eveningWithEncore()
	for name, now := range map[string]time.Time{
		"during a song":    goodbyeAt.Add(-time.Second),
		"too late to fade": goodbyeAt.Add(EncoreListen - SkipFade),
		"after the show":   timeline.EndsAt(),
	} {
		if _, err := timeline.AddEncore(encore(), now); !errors.Is(err, ErrNoEncore) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if _, err := evening().AddEncore(encore(), evening().EndsAt().Add(-10*time.Second)); !errors.Is(err, ErrNoEncore) {
		t.Errorf("nothing was prepared: %v", err)
	}
}

func TestTheConductorListensOnlyDuringTheGoodbye(t *testing.T) {
	timeline, goodbyeAt := eveningWithEncore()
	settled := map[string]bool{"s4": true}
	if decision := timeline.NextDecision(goodbyeAt.Add(-time.Minute), settled); decision.Kind != DecisionWeighEncore || !decision.At.Equal(goodbyeAt) {
		t.Errorf("before: %+v", decision)
	}
	if decision := timeline.NextDecision(goodbyeAt.Add(EncoreListen-SkipFade), settled); decision.Kind != DecisionFinish {
		t.Errorf("after: %+v", decision)
	}
}

func TestCuesTellTheWholeEvening(t *testing.T) {
	timeline := evening()
	cues := timeline.Cues()
	if len(cues) != len(timeline.Segments)+1 || cues[0].Current.SegmentID != "s1" || cues[len(cues)-1].Current.Kind != SegmentFinished {
		t.Errorf("%+v", cues)
	}
}
