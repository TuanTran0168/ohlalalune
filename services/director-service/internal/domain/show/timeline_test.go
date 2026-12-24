package show

import (
	"errors"
	"math/rand/v2"
	"testing"
	"time"
)

var startsAt = time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC)

func song(title string, duration time.Duration) Performance {
	return Performance{Title: title, Duration: duration, Source: Source{Kind: SourceYouTube, VideoID: "abcdefghijk"}}
}

func evening() Timeline {
	segments := []Segment{
		{ID: "s1", Kind: SegmentBlackout, Duration: 4 * time.Second},
		{ID: "s2", Kind: SegmentSong, Duration: 200 * time.Second, PerformanceID: "first", StagingMode: StagingBigScreen},
		{ID: "s3", Kind: SegmentInterlude, Duration: 40 * time.Second},
		{ID: "s4", Kind: SegmentSong, Duration: 180 * time.Second, PerformanceID: "default", StagingMode: StagingSingerBesideScreen, IsRequestSlot: true},
		{ID: "s5", Kind: SegmentFinale, Duration: 20 * time.Second},
	}
	LayOut(segments)
	return Timeline{
		ShowID: "show", Revision: 1, Status: StatusScheduled, Mode: ModeOnce, SceneryKeys: []string{"velvet_room"},
		DoorsOpenAt: startsAt.Add(-20 * time.Minute), StartsAt: startsAt, Segments: segments,
		Performances: map[string]Performance{"first": song("first", 200*time.Second), "default": song("default", 180*time.Second)},
	}
}

func assertContiguous(t *testing.T, timeline Timeline) {
	t.Helper()
	expected := time.Duration(0)
	for _, segment := range timeline.Segments {
		if segment.Offset != expected || segment.Duration <= 0 {
			t.Fatalf("segment %s is at %v for %v, expected to start at %v", segment.ID, segment.Offset, segment.Duration, expected)
		}
		expected += segment.Duration
	}
}

func TestSkipCurrentShortensOnlyTheRunningSegment(t *testing.T) {
	original := evening()
	now := startsAt.Add(60 * time.Second)
	changed, err := original.SkipCurrent(now)
	if err != nil {
		t.Fatal(err)
	}
	assertContiguous(t, changed)
	if changed.Revision != 2 || original.Segments[1].Duration != 200*time.Second {
		t.Fatal("a change must be a new revision and leave the original alone")
	}
	if before, after := original.Resolve(now).Current, changed.Resolve(now).Current; before.SegmentID != after.SegmentID || !before.StartsAt.Equal(after.StartsAt) {
		t.Fatal("the running song must not jump")
	}
	if got := changed.Resolve(now.Add(SkipFade)).Current.SegmentID; got != "s3" {
		t.Fatalf("after the fade the show is at %s", got)
	}
	if _, err := changed.SkipCurrent(now.Add(time.Second)); !errors.Is(err, ErrAlreadyEnding) {
		t.Fatalf("skipping twice: %v", err)
	}
}

func TestSkipCurrentNeedsARunningShow(t *testing.T) {
	timeline := evening()
	for _, now := range []time.Time{startsAt.Add(-time.Second), timeline.EndsAt()} {
		if _, err := timeline.SkipCurrent(now); !errors.Is(err, ErrNotRunning) {
			t.Errorf("at %v: %v", now, err)
		}
	}
}

func TestFillRequestSlotMovesWhatFollows(t *testing.T) {
	timeline := evening()
	requested := Performance{Title: "requested", Duration: 240 * time.Second, Source: Source{Kind: SourceSynthesized, ArrangementKey: "moon_bolero"}}
	changed, err := timeline.FillRequestSlot("s4", "wanted", requested, startsAt.Add(214*time.Second))
	if err != nil {
		t.Fatal(err)
	}
	assertContiguous(t, changed)
	if changed.Segments[3].StagingMode != StagingSingerSolo {
		t.Error("the staging must follow what the new source allows")
	}
	if len(timeline.Performances) != 2 {
		t.Error("the original must not learn about the new song")
	}
	if _, err := timeline.FillRequestSlot("s4", "wanted", requested, startsAt.Add(235*time.Second)); !errors.Is(err, ErrSlotLocked) {
		t.Errorf("late change: %v", err)
	}
	if _, err := timeline.FillRequestSlot("s2", "wanted", requested, startsAt); !errors.Is(err, ErrNoSuchSlot) {
		t.Errorf("ordinary song: %v", err)
	}
}

func TestDecisionsComeInOrder(t *testing.T) {
	timeline := evening()
	slot := timeline.NextDecision(startsAt, nil)
	if slot.Kind != DecisionFillSlot || !slot.At.Equal(startsAt.Add(214*time.Second)) {
		t.Fatalf("first decision: %+v", slot)
	}
	finish := timeline.NextDecision(startsAt, map[string]bool{"s4": true})
	if finish.Kind != DecisionFinish || !finish.At.Equal(timeline.EndsAt()) {
		t.Fatalf("second decision: %+v", finish)
	}
	finished, err := timeline.Finish(timeline.EndsAt())
	if err != nil {
		t.Fatal(err)
	}
	if last := finished.NextDecision(timeline.EndsAt(), nil); last.Kind != DecisionRetireStates {
		t.Fatalf("last decision: %+v", last)
	}
}

func TestCuesNeverGoBackwards(t *testing.T) {
	random := rand.New(rand.NewPCG(1, 2))
	for range 200 {
		timeline, now := evening(), startsAt.Add(-time.Minute)
		previous := timeline.Resolve(now).Order
		for now.Before(timeline.EndsAt().Add(time.Minute)) {
			now = now.Add(time.Duration(random.IntN(20_000)) * time.Millisecond)
			if random.IntN(4) == 0 {
				if changed, err := timeline.SkipCurrent(now); err == nil {
					timeline = changed
				}
			}
			order := timeline.Resolve(now).Order
			for index := range order {
				if order[index] != previous[index] {
					if order[index] < previous[index] {
						t.Fatalf("order went from %v to %v", previous, order)
					}
					break
				}
			}
			previous = order
		}
	}
}

func TestSourcePolicies(t *testing.T) {
	youTube := song("song", time.Minute)
	if err := youTube.CheckStaging(StagingSingerSolo); !errors.Is(err, ErrStagingNotAllowed) {
		t.Error("YouTube must stay visible, so a lone singer is not allowed")
	}
	if err := youTube.CheckStaging(StagingBlendedVideo); !errors.Is(err, ErrStagingNotAllowed) {
		t.Error("nothing may be drawn over YouTube")
	}
	licensed := Performance{Source: Source{Kind: SourceLicensedAudio, URL: "https://media.example/song.mp3"}}
	if err := licensed.Validate(); !errors.Is(err, ErrRightsNoteRequired) {
		t.Errorf("licensed audio without a note: %v", err)
	}
	licensed.RightsNote = "written permission, 2026-12-01"
	if err := licensed.Validate(); err != nil {
		t.Error(err)
	}
	licensed.Source.URL = "http://media.example/song.mp3"
	if licensed.Validate() == nil {
		t.Error("plain http must be refused")
	}
}
