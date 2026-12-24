package application

import (
	"context"
	"io"
	"log/slog"
	"maps"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/moderation"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/songrequest"
)

// memory is the smallest set of stores these use cases need. The SQL behind the
// real ones is tested against PostgreSQL in internal/adapters/postgres. A method
// that is not written here panics, which shows a test relying on it by accident.
type memory struct {
	shows           map[string]show.Timeline
	requestable     []RequestableSong
	encore          show.Encore
	encoreShare     float64
	tallies         []songrequest.Tally
	states          map[string]moderation.State
	reports         map[string]map[string]bool
	isRetired       bool
	conflictsToFake int
	announced       []string
	holder          string
	now             time.Time
}

func newMemory(timelines ...show.Timeline) *memory {
	store := &memory{shows: map[string]show.Timeline{}, states: map[string]moderation.State{}, reports: map[string]map[string]bool{}}
	for _, timeline := range timelines {
		store.shows[timeline.ShowID] = timeline
	}
	return store
}

func (store *memory) Now() time.Time { return store.now }

func (store *memory) Direct() Stores {
	return Stores{
		Shows: memoryShows{memory: store}, SongRequests: memoryRequests{memory: store}, Tables: memoryTables{},
		Guests: memoryGuests{}, Moderation: memoryModeration{memory: store}, Announcer: memoryAnnouncer{store}, Moments: memoryMoments{memory: store},
	}
}

func (store *memory) Run(ctx context.Context, work func(context.Context, Stores) error) error {
	shows, announced := maps.Clone(store.shows), len(store.announced)
	err := work(ctx, store.Direct())
	if err != nil {
		store.shows, store.announced = shows, store.announced[:announced]
	}
	return err
}

type memoryShows struct {
	ShowStore
	*memory
}

func (shows memoryShows) Find(_ context.Context, showID string) (show.Timeline, error) {
	timeline, exists := shows.shows[showID]
	if !exists {
		return timeline, ErrShowNotFound
	}
	return timeline, nil
}

func (shows memoryShows) Save(_ context.Context, changed show.Timeline, _ ShowEventKind) error {
	if shows.conflictsToFake > 0 {
		shows.conflictsToFake--
		return ErrRevisionConflict
	}
	if shows.shows[changed.ShowID].Revision != changed.Revision-1 {
		return ErrRevisionConflict
	}
	shows.shows[changed.ShowID] = changed
	return nil
}

func (shows memoryShows) ListRequestable(context.Context, string) ([]RequestableSong, error) {
	return shows.requestable, nil
}

func (shows memoryShows) FindEncore(context.Context, string) (show.Encore, error) {
	return shows.encore, nil
}

type memoryMoments struct {
	MomentStore
	*memory
}

func (moments memoryMoments) LargestShare(context.Context, string, string, time.Time) (float64, error) {
	return moments.encoreShare, nil
}

func (shows memoryShows) MarkRetired(context.Context, string) error {
	shows.isRetired = true
	return nil
}

type memoryRequests struct {
	SongRequestStore
	*memory
}

func (requests memoryRequests) Tally(context.Context, string) ([]songrequest.Tally, error) {
	return requests.tallies, nil
}

type memoryTables struct{ TableStore }

func (memoryTables) ListIDs(context.Context, string) ([]string, error) { return []string{"table"}, nil }

type memoryGuests struct{ GuestStore }

func (memoryGuests) Lock(context.Context, string) error { return nil }

type memoryModeration struct {
	ModerationStore
	*memory
}

func (store memoryModeration) Load(_ context.Context, guestID string) (moderation.State, error) {
	state := store.states[guestID]
	state.GuestID = guestID
	return state, nil
}

func (store memoryModeration) SaveMute(_ context.Context, guestID string, until time.Time, _ string) error {
	state := store.states[guestID]
	state.MutedUntil = until
	store.states[guestID] = state
	return nil
}

func (store memoryModeration) RaiseRevision(_ context.Context, guestID string) (int64, error) {
	state := store.states[guestID]
	state.Revision++
	store.states[guestID] = state
	return state.Revision, nil
}

func (store memoryModeration) SetBlocked(_ context.Context, guestID, otherID string, isBlocked bool) error {
	state, _, err := store.states[guestID].SetBlocked(otherID, isBlocked)
	store.states[guestID] = state
	return err
}

func (store memoryModeration) InsertReport(_ context.Context, report Report, _ time.Time) error {
	if store.reports[report.Message.AuthorID] == nil {
		store.reports[report.Message.AuthorID] = map[string]bool{}
	}
	store.reports[report.Message.AuthorID][report.ReporterID] = true
	return nil
}

func (store memoryModeration) CountRecentReporters(_ context.Context, authorID string, _ time.Time) (int, error) {
	return len(store.reports[authorID]), nil
}

type memoryAnnouncer struct{ *memory }

func (announcer memoryAnnouncer) add(what string) error {
	announcer.announced = append(announcer.announced, what)
	return nil
}
func (announcer memoryAnnouncer) ShowChanged(context.Context, show.Timeline) error {
	return announcer.add("show changed")
}
func (announcer memoryAnnouncer) ShowRetired(context.Context, string) error {
	return announcer.add("show retired")
}
func (announcer memoryAnnouncer) TableChanged(context.Context, seating.Table) error {
	return announcer.add("table changed")
}
func (announcer memoryAnnouncer) TableRetired(context.Context, string, string) error {
	return announcer.add("table retired")
}
func (announcer memoryAnnouncer) ModerationChanged(context.Context, moderation.State) error {
	return announcer.add("moderation changed")
}

func (store *memory) Acquire(_ context.Context, _, holderID string, _ time.Duration) (bool, error) {
	if store.holder == "" {
		store.holder = holderID
	}
	return store.holder == holderID, nil
}
func (store *memory) Release(context.Context, string, string) error { store.holder = ""; return nil }

type alwaysAllow struct{}

func (alwaysAllow) Allow(context.Context, RateLimit, string) bool { return true }

var quiet = slog.New(slog.NewTextHandler(io.Discard, nil))
