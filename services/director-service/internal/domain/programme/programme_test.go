package programme

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func counter() func() string {
	count := 0
	return func() string { count++; return fmt.Sprintf("id-%d", count) }
}

func plan() Programme {
	song := func(key string, source show.Source) PlannedPerformance {
		return PlannedPerformance{Key: key, Mood: scene.MoodWarm, Performance: show.Performance{Title: key, Duration: 3 * time.Minute, BeatsPerMinute: 72, Source: source}}
	}
	return Programme{
		Title: "Evening", Mode: show.ModeOnce, SceneryKeys: []string{"moonlit_wharf"}, Seed: 7,
		StartsAt: time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC), DoorsOpenBefore: 20 * time.Minute,
		Performances: []PlannedPerformance{
			song("video", show.Source{Kind: show.SourceYouTube, VideoID: "abcdefghijk"}),
			song("band", show.Source{Kind: show.SourceSynthesized, ArrangementKey: "rain_waltz"}),
		},
		RunningOrder: []PlannedSegment{
			{Kind: show.SegmentBlackout},
			{Kind: show.SegmentSong, SongKey: "video"},
			{Kind: show.SegmentInterlude, Duration: time.Minute},
			{Kind: show.SegmentSong, SongKey: "video", StagingMode: show.StagingSingerBesideScreen, IsRequestSlot: true},
		},
		RequestableSongKeys: []string{"band"},
	}
}

func TestCompilesAnEvening(t *testing.T) {
	evening, err := Compile(plan(), counter())
	if err != nil {
		t.Fatal(err)
	}
	timeline, requestable := evening.Timeline, evening.Requestable
	if timeline.TotalDuration() != 4*time.Second+3*time.Minute+time.Minute+3*time.Minute {
		t.Errorf("total duration %v", timeline.TotalDuration())
	}
	if timeline.Segments[1].StagingMode != show.StagingBigScreen {
		t.Errorf("default staging %v", timeline.Segments[1].StagingMode)
	}
	if len(timeline.Performances) != 1 || len(requestable) != 1 {
		t.Errorf("%d performances, %d requestable", len(timeline.Performances), len(requestable))
	}
}

func TestReportsEveryMistakeTogether(t *testing.T) {
	broken := plan()
	broken.Title = ""
	broken.SceneryKeys = []string{"moon_base"}
	broken.RunningOrder[1].StagingMode = show.StagingSingerSolo
	broken.RunningOrder[2].StagingMode = show.StagingBigScreen
	broken.RequestableSongKeys = []string{"missing"}
	_, err := Compile(broken, counter())
	if err == nil {
		t.Fatal("expected mistakes")
	}
	for _, expected := range []string{"title", "moon_base", "running order 2", "running order 3", "missing"} {
		if !strings.Contains(err.Error(), expected) {
			t.Errorf("%q does not mention %q", err, expected)
		}
	}
}

func TestAnEncoreIsPreparedButNotAnnounced(t *testing.T) {
	prepared := plan()
	prepared.RunningOrder = append(prepared.RunningOrder, PlannedSegment{Kind: show.SegmentFinale})
	prepared.Encore = &PlannedEncore{SongKey: "band"}
	evening, err := Compile(prepared, counter())
	if err != nil {
		t.Fatal(err)
	}
	segments := evening.Timeline.Segments
	asking, goodbye := segments[len(segments)-2], segments[len(segments)-1]
	if asking.EncoreShare != show.EncoreShare || asking.Duration != show.EncoreListen {
		t.Errorf("%+v", asking)
	}
	if goodbye.EncoreShare != 0 || goodbye.Duration != show.EncoreCount || goodbye.Kind != show.SegmentFinale {
		t.Errorf("%+v", goodbye)
	}
	if evening.Encore == nil || evening.Encore.Performance.Title != "band" || evening.Encore.StagingMode == "" || evening.Timeline.Performs(evening.Encore.PerformanceID) {
		t.Errorf("%+v", evening.Encore)
	}
	if hidden := evening.Hidden(); len(hidden) != 2 {
		t.Errorf("%d hidden songs", len(hidden))
	}

	for name, spoil := range map[string]func(*Programme){
		"an unknown song":     func(plan *Programme) { plan.Encore = &PlannedEncore{SongKey: "lost"} },
		"no finale":           func(plan *Programme) { plan.RunningOrder = plan.RunningOrder[:2] },
		"an always-open room": func(plan *Programme) { plan.Mode = show.ModeLoop },
		"a wrong staging": func(plan *Programme) {
			plan.Encore = &PlannedEncore{SongKey: "band", StagingMode: show.StagingBigScreen}
		},
	} {
		spoiled := prepared
		spoil(&spoiled)
		if _, err := Compile(spoiled, counter()); err == nil || !strings.Contains(err.Error(), "encore") {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestEverySongHasItsOwnClothesUnlessSomebodyChoseThem(t *testing.T) {
	folk := plan()
	folk.Performances[0].Genre = show.GenreFolk
	evening, err := Compile(folk, counter())
	if err != nil {
		t.Fatal(err)
	}
	sung := evening.Timeline.Segments[1]
	if expected := folk.Performances[0].DressForSong(); expected == "" || sung.Costume != expected {
		t.Errorf("sung in %q, expected %q", sung.Costume, expected)
	}

	folk.Look.Costume = "emerald_gown"
	if evening, err = Compile(folk, counter()); err != nil {
		t.Fatal(err)
	}
	for _, segment := range evening.Timeline.Segments {
		if segment.Costume != "" {
			t.Errorf("%s has clothes of its own, but one dress was chosen for the evening", segment.ID)
		}
	}
}
