package postgres

import (
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func band(key string) programme.PlannedPerformance {
	return programme.PlannedPerformance{Key: key, Mood: scene.MoodWarm, Performance: show.Performance{
		Title: key, Artist: "The house band", Duration: time.Minute, BeatsPerMinute: 72, Source: show.Source{Kind: show.SourceSynthesized, ArrangementKey: "rain_waltz"},
	}}
}

func eveningWithEncore(t *testing.T, startsAt time.Time) show.Timeline {
	t.Helper()
	return eveningEndingWith(t, startsAt, band("secret"))
}

func eveningEndingWith(t *testing.T, startsAt time.Time, encore programme.PlannedPerformance) show.Timeline {
	t.Helper()
	timeline, err := application.ImportProgramme{Work: work(), Identifiers: identifiers}.Execute(t.Context(), programme.Programme{
		Title: "Evening", Mode: show.ModeOnce, SceneryKeys: []string{"velvet_room"}, Seed: 7, StartsAt: startsAt,
		Performances: []programme.PlannedPerformance{band("song"), encore},
		RunningOrder: []programme.PlannedSegment{{Kind: show.SegmentSong, SongKey: "song"}, {Kind: show.SegmentFinale}},
		Encore:       &programme.PlannedEncore{SongKey: encore.Key},
	})
	if err != nil {
		t.Fatal(err)
	}
	return timeline
}

func asked(showID string, at time.Time, share float64) application.Moment {
	audience := int64(4)
	return application.Moment{ShowID: showID, At: at, AudienceCount: &audience, Gestures: map[string]application.GestureLevel{application.GestureEncore: {Share: &share}}}
}

func TestAnEncoreComesFromWhatTheRoomDid(t *testing.T) {
	now := moment()
	timeline := eveningWithEncore(t, now.Add(-time.Minute-10*time.Second))
	moments := work().Direct().Moments
	conductor := application.Conductor{Work: work(), Leases: Leases{Pool: pool}, Clock: stubClock{now}, Logger: slog.New(slog.DiscardHandler), HolderID: "one"}
	step := func() show.Timeline {
		t.Helper()
		if _, _, err := conductor.Step(t.Context(), timeline.ShowID, map[string]bool{}); err != nil {
			t.Fatal(err)
		}
		found, err := work().Direct().Shows.Find(t.Context(), timeline.ShowID)
		if err != nil {
			t.Fatal(err)
		}
		return found
	}
	if found := step(); found.Revision != 1 {
		t.Fatal("nobody asked")
	}
	// Two instances tell the same moment, and one show is long gone.
	if err := moments.Record(t.Context(), []application.Moment{asked(timeline.ShowID, now, 0.5), asked(timeline.ShowID, now, 0.25), asked(identifiers.NewID(), now, 1)}); err != nil {
		t.Fatal(err)
	}
	if stored, err := moments.List(t.Context(), timeline.ShowID); err != nil || len(stored) != 1 || *stored[0].Gestures[application.GestureEncore].Share != 0.5 {
		t.Fatalf("%+v, %v", stored, err)
	}
	found := step()
	if found.Revision != 2 || len(found.Segments) != 5 || found.Performances[found.Segments[3].PerformanceID].Title != "secret" || found.Segments[3].Duration != time.Minute {
		t.Fatalf("%+v", found.Segments)
	}
	if again := step(); again.Revision != 2 {
		t.Error("the singer came back twice")
	}
}

func TestOnlyThoseWhoWereThereReliveTheEvening(t *testing.T) {
	now := moment()
	timeline := eveningWithEncore(t, now.Add(-time.Hour))
	wasThere, wasNot := newGuest(t, "Was there"), newGuest(t, "Was not")
	history := History{Pool: pool}
	if err := history.Record(t.Context(), []application.Attendance{{ShowID: timeline.ShowID, GuestID: wasThere.ID, SegmentID: "s1", PerformanceID: timeline.Segments[0].PerformanceID}}); err != nil {
		t.Fatal(err)
	}
	stores := work().Direct()
	memories := application.Memories{Shows: stores.Shows, Moments: stores.Moments, Attendance: history}
	if _, err := memories.Relive(t.Context(), timeline.ShowID, wasThere.ID); !errors.Is(err, application.ErrNotRemembered) {
		t.Errorf("before the end: %v", err)
	}
	if _, err := (application.ChangeShow{Work: work(), Clock: stubClock{now}}).Finish(t.Context(), timeline.ShowID); err != nil {
		t.Fatal(err)
	}
	if err := stores.Moments.Record(t.Context(), []application.Moment{asked(timeline.ShowID, now.Add(2*time.Second), 0.1), asked(timeline.ShowID, now, 0.2)}); err != nil {
		t.Fatal(err)
	}
	memory, err := memories.Relive(t.Context(), timeline.ShowID, wasThere.ID)
	if err != nil || len(memory.Cues) != 4 || len(memory.Moments) != 2 || !memory.Moments[0].At.Equal(now) {
		t.Errorf("%+v, %v", memory, err)
	}
	if _, err := memories.Relive(t.Context(), timeline.ShowID, wasNot.ID); !errors.Is(err, application.ErrNotAttended) {
		t.Errorf("somebody who was elsewhere: %v", err)
	}
}

func TestTheOfficeKnowsOfAHiddenSongOfOthers(t *testing.T) {
	startsAt := moment().Add(time.Hour)
	endingWith := func(source show.Source) string {
		encore := band("encore")
		encore.Source = source
		return eveningEndingWith(t, startsAt, encore).ShowID
	}
	video := endingWith(show.Source{Kind: show.SourceYouTube, VideoID: "abcdefghijk"})
	track := endingWith(show.Source{Kind: show.SourceEmbedded, Provider: "soundcloud", TrackID: "293"})
	without := eveningWithEncore(t, startsAt).ShowID
	items, err := House{Pool: pool}.ListHouse(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	found := map[string]bool{}
	for _, item := range items {
		found[item.Timeline.ShowID] = item.HasHiddenVideo
	}
	if hasVideo, isListed := found[without]; !found[video] || !found[track] || hasVideo || !isListed {
		t.Errorf("%v", found)
	}
}
