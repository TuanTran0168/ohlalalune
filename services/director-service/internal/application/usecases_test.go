package application

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/moderation"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/songrequest"
)

var startsAt = time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC)

func evening() show.Timeline {
	synthesized := func(title string) show.Performance {
		return show.Performance{Title: title, Duration: time.Minute, Source: show.Source{Kind: show.SourceSynthesized, ArrangementKey: "rain_waltz"}}
	}
	segments := []show.Segment{
		{ID: "s1", Kind: show.SegmentSong, Duration: time.Minute, PerformanceID: "first", StagingMode: show.StagingSingerSolo},
		{ID: "s2", Kind: show.SegmentSong, Duration: time.Minute, PerformanceID: "default", StagingMode: show.StagingSingerSolo, IsRequestSlot: true},
	}
	show.LayOut(segments)
	return show.Timeline{
		ShowID: "show", Revision: 1, Status: show.StatusScheduled, Mode: show.ModeOnce, SceneryKeys: []string{"velvet_room"},
		StartsAt: startsAt, DoorsOpenAt: startsAt.Add(-time.Minute), Segments: segments,
		Performances: map[string]show.Performance{"first": synthesized("first"), "default": synthesized("default")},
	}
}

func TestSkippingRetriesAfterAConflict(t *testing.T) {
	store := newMemory(evening())
	store.now, store.conflictsToFake = startsAt.Add(10*time.Second), 2
	changed, err := ChangeShow{Work: store, Clock: store}.SkipSegment(context.Background(), "show")
	if err != nil || changed.Revision != 2 {
		t.Fatalf("revision %d, %v", changed.Revision, err)
	}
	if !slices.Equal(store.announced, []string{"show changed"}) {
		t.Errorf("only the attempt that succeeded may be announced, got %v", store.announced)
	}
	store.conflictsToFake = maximumConflictRetries
	if _, err := (ChangeShow{Work: store, Clock: store}).Cancel(context.Background(), "show"); !errors.Is(err, ErrRevisionConflict) {
		t.Errorf("endless conflicts must end with an error, got %v", err)
	}
}

func TestConductorRunsAWholeEvening(t *testing.T) {
	store := newMemory(evening())
	store.requestable = []RequestableSong{{PerformanceID: "wanted", Performance: show.Performance{Title: "wanted", Duration: 2 * time.Minute, Source: show.Source{Kind: show.SourceSynthesized, ArrangementKey: "moon_bolero"}}}}
	store.tallies = []songrequest.Tally{{PerformanceID: "wanted", Count: 2, FirstRequestedAt: startsAt}}
	conductor := Conductor{Work: store, Leases: store, Clock: store, Logger: quiet, HolderID: "one"}
	settled := map[string]bool{}
	step := func() (time.Duration, bool) {
		t.Helper()
		wait, isDone, err := conductor.Step(context.Background(), "show", settled)
		if err != nil {
			t.Fatal(err)
		}
		return wait, isDone
	}

	store.now = startsAt
	if wait, _ := step(); wait != leaseRenewEvery || store.shows["show"].Revision != 1 {
		t.Fatalf("nothing is due yet, waited %v", wait)
	}
	store.now = startsAt.Add(30 * time.Second)
	step()
	if chosen := store.shows["show"].Segments[1]; chosen.PerformanceID != "wanted" || chosen.Duration != 2*time.Minute {
		t.Fatalf("the requested song was not chosen: %+v", chosen)
	}
	step()
	if store.shows["show"].Revision != 2 {
		t.Fatal("a slot must be decided once")
	}
	store.now = startsAt.Add(3 * time.Minute)
	step()
	if store.shows["show"].Status != show.StatusFinished {
		t.Fatal("the show must be finished")
	}
	store.now = store.now.Add(show.RetireAfter)
	if _, isDone := step(); !isDone || !store.isRetired {
		t.Fatal("the old show must be retired")
	}
	expected := []string{"show changed", "show changed", "table retired", "show retired"}
	if !slices.Equal(store.announced, expected) {
		t.Errorf("announced %v", store.announced)
	}
}

func TestConductorKeepsTheDefaultSongWhenNobodyAsked(t *testing.T) {
	store := newMemory(evening())
	store.now = startsAt.Add(30 * time.Second)
	settled := map[string]bool{}
	conductor := Conductor{Work: store, Leases: store, Clock: store, Logger: quiet, HolderID: "one"}
	if _, _, err := conductor.Step(context.Background(), "show", settled); err != nil {
		t.Fatal(err)
	}
	if store.shows["show"].Revision != 1 || !settled["s2"] {
		t.Error("the timeline must stay the same and the slot must be settled")
	}
}

func TestTheRoomGetsItsEncoreWhenHalfOfItAsks(t *testing.T) {
	timeline := evening()
	timeline.Segments = append(timeline.Segments, show.Segment{ID: "goodbye", Kind: show.SegmentFinale, Duration: show.EncoreListen, EncoreShare: show.EncoreShare})
	show.LayOut(timeline.Segments)
	store := newMemory(timeline)
	store.encore = show.Encore{PerformanceID: "encore", Performance: show.Performance{Title: "one more", Duration: time.Minute}}
	store.now = timeline.EndsAt().Add(-30 * time.Second)
	conductor := Conductor{Work: store, Leases: store, Clock: store, Logger: quiet, HolderID: "one"}
	step := func() time.Duration {
		t.Helper()
		wait, _, err := conductor.Step(context.Background(), "show", map[string]bool{"s2": true})
		if err != nil {
			t.Fatal(err)
		}
		return wait
	}

	store.encoreShare = 0.45
	if wait := step(); wait != weighEncoreEvery || store.shows["show"].Revision != 1 {
		t.Fatalf("too few asked, waited %v", wait)
	}
	store.encoreShare = show.EncoreShare
	store.conflictsToFake = 1 // another Director was faster
	step()
	step()
	step()
	if changed := store.shows["show"]; changed.Revision != 2 || !changed.Performs("encore") || !slices.Equal(store.announced, []string{"show changed"}) {
		t.Errorf("revision %d, announced %v", changed.Revision, store.announced)
	}
}

func TestOnlyTheLeaseHolderDecides(t *testing.T) {
	store := newMemory(evening())
	store.now, store.holder = startsAt.Add(time.Hour), "somebody else"
	wait, isDone, err := Conductor{Work: store, Leases: store, Clock: store, Logger: quiet, HolderID: "one"}.Step(context.Background(), "show", nil)
	if err != nil || isDone || wait != leaseRenewEvery || store.shows["show"].Revision != 1 {
		t.Errorf("waited %v, done %v, %v", wait, isDone, err)
	}
}

type archive map[string]ReportedMessage

func (messages archive) Find(_ context.Context, messageID string) (ReportedMessage, error) {
	message, exists := messages[messageID]
	if !exists {
		return message, ErrMessageNotFound
	}
	return message, nil
}

func TestThreeDifferentReportersMuteAGuest(t *testing.T) {
	store := newMemory()
	store.now = startsAt
	useCase := Moderation{Work: store, Archive: archive{"m": {MessageID: "m", AuthorID: "rude", Text: "..."}}, Limiter: alwaysAllow{}, Clock: store}
	for _, reporter := range []string{"a", "a", "b"} {
		if err := useCase.Report(context.Background(), reporter, "m", "insult"); err != nil {
			t.Fatal(err)
		}
	}
	if store.states["rude"].IsMuted(startsAt) || len(store.announced) != 0 {
		t.Fatal("two different reporters are not enough")
	}
	if err := useCase.Report(context.Background(), "c", "m", "insult"); err != nil {
		t.Fatal(err)
	}
	if !store.states["rude"].IsMuted(startsAt) || !slices.Equal(store.announced, []string{"moderation changed"}) {
		t.Fatalf("the guest must be muted, announced %v", store.announced)
	}
	if err := useCase.Report(context.Background(), "rude", "m", "insult"); !errors.Is(err, moderation.ErrOwnMessage) {
		t.Errorf("own message: %v", err)
	}
	if err := useCase.Report(context.Background(), "a", "unknown", "insult"); !errors.Is(err, ErrMessageNotFound) {
		t.Errorf("unknown message: %v", err)
	}
}

func TestBlockingTwiceAnnouncesOnce(t *testing.T) {
	store := newMemory()
	useCase := Moderation{Work: store, Limiter: alwaysAllow{}, Clock: store}
	for range 2 {
		if err := useCase.SetBlocked(context.Background(), "a", "b", true); err != nil {
			t.Fatal(err)
		}
	}
	if len(store.announced) != 1 || !slices.Equal(store.states["a"].BlockedGuestIDs, []string{"b"}) {
		t.Errorf("announced %v, blocked %v", store.announced, store.states["a"].BlockedGuestIDs)
	}
}

type lateDatabase struct{ GuestStore }

func (lateDatabase) FindByTokenHash(context.Context, []byte) (guest.Guest, error) {
	return guest.Guest{}, context.DeadlineExceeded
}

type workWithLateDatabase struct{ UnitOfWork }

func (workWithLateDatabase) Direct() Stores { return Stores{Guests: lateDatabase{}} }

func TestALateDatabaseCostsNobodyTheirIdentity(t *testing.T) {
	sessions := GuestSessions{Work: workWithLateDatabase{}, Limiter: alwaysAllow{}, Clock: newMemory()}
	if _, secret, err := sessions.Open(context.Background(), "a known secret", "Lan", "", "address"); !errors.Is(err, context.DeadlineExceeded) || secret != "" {
		t.Errorf("secret %q, %v", secret, err)
	}
}

func TestNobodyIsAdmittedBeforeTheDoorsOpen(t *testing.T) {
	store := newMemory(evening())
	store.now = evening().DoorsOpenAt.Add(-time.Second)
	_, _, err := AdmitGuest{Work: store, Shows: store.Direct().Shows, Limiter: alwaysAllow{}, Clock: store}.Execute(context.Background(), guest.Guest{ID: "guest"}, "show")
	if !errors.Is(err, ErrDoorsClosed) {
		t.Errorf("got %v", err)
	}
}

func TestAClosedLoopAdmitsNobody(t *testing.T) {
	timeline := evening()
	timeline.Mode, timeline.Status = show.ModeLoop, show.StatusCancelled
	store := newMemory(timeline)
	store.now = startsAt
	_, _, err := AdmitGuest{Work: store, Shows: store.Direct().Shows, Limiter: alwaysAllow{}, Clock: store}.Execute(context.Background(), guest.Guest{ID: "guest"}, "show")
	if !errors.Is(err, ErrShowOver) {
		t.Errorf("got %v", err)
	}
}
