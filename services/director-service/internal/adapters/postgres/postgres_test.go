package postgres

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/url"
	"os"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

const testConnections = 20

var pool *pgxpool.Pool

// These tests need a server they may create a database on:
//
//	TEST_DATABASE_URL=postgres://ohlalalune:ohlalalune-local@localhost:25432/ohlalalune go test ./...
func TestMain(m *testing.M) {
	address := os.Getenv("TEST_DATABASE_URL")
	if address == "" {
		fmt.Println("skipped: TEST_DATABASE_URL is not set")
		return
	}
	os.Exit(runWithDatabase(m, address))
}

func runWithDatabase(m *testing.M, address string) int {
	ctx := context.Background()
	name := "test_" + strings.ReplaceAll(system.Identifiers{}.NewID(), "-", "")
	administrator, err := pgx.Connect(ctx, address)
	if err != nil {
		panic(err)
	}
	defer administrator.Close(ctx)
	if _, err := administrator.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		panic(err)
	}
	defer func() { _, _ = administrator.Exec(ctx, "DROP DATABASE "+name+" WITH (FORCE)") }()
	parsed, _ := url.Parse(address)
	parsed.Path = "/" + name
	if pool, err = database.Connect(ctx, parsed.String(), "director-test", testConnections); err != nil {
		panic(err)
	}
	defer pool.Close()
	var waitGroup sync.WaitGroup
	for range 3 { // several instances start together
		waitGroup.Go(func() {
			if err := Migrate(ctx, pool); err != nil {
				panic(err)
			}
		})
	}
	waitGroup.Wait()
	return m.Run()
}

type stubClock struct{ now time.Time }

func (clock stubClock) Now() time.Time { return clock.now }

type allowAll struct{}

func (allowAll) Allow(context.Context, application.RateLimit, string) bool { return true }

type oneArea struct{}

func (oneArea) Assign(context.Context, string, string) string { return "area-1" }

var identifiers = system.Identifiers{}

func work() *UnitOfWork { return NewUnitOfWork(pool, identifiers, system.Clock{}, outbox.NewBell()) }

func newShow(t *testing.T, mode show.Mode) (show.Timeline, string) {
	t.Helper()
	song := func(key string) programme.PlannedPerformance {
		return programme.PlannedPerformance{Key: key, Mood: scene.MoodWarm, Performance: show.Performance{
			Title: key, Duration: time.Minute, BeatsPerMinute: 80, Source: show.Source{Kind: show.SourceSynthesized, ArrangementKey: "rain_waltz"},
		}}
	}
	timeline, err := application.ImportProgramme{Work: work(), Identifiers: identifiers}.Execute(t.Context(), programme.Programme{
		Title: "Evening", Mode: mode, SceneryKeys: []string{"moonlit_wharf"}, StartsAt: time.Now().Add(time.Hour),
		Performances:        []programme.PlannedPerformance{song("first"), song("second"), song("wanted")},
		RunningOrder:        []programme.PlannedSegment{{Kind: show.SegmentSong, SongKey: "first"}, {Kind: show.SegmentSong, SongKey: "second", IsRequestSlot: mode == show.ModeOnce}},
		RequestableSongKeys: []string{"wanted"},
	})
	if err != nil {
		t.Fatal(err)
	}
	songs, err := work().Direct().Shows.ListRequestable(t.Context(), timeline.ShowID)
	if err != nil || len(songs) != 1 || songs[0].Performance.Duration != time.Minute {
		t.Fatalf("requestable songs: %+v, %v", songs, err)
	}
	return timeline, songs[0].PerformanceID
}

func newGuest(t *testing.T, name string) guest.Guest {
	t.Helper()
	newcomer := guest.Guest{ID: identifiers.NewID(), DisplayName: name}
	if err := work().Direct().Guests.Insert(t.Context(), newcomer, []byte(newcomer.ID), time.Now()); err != nil {
		t.Fatal(err)
	}
	return newcomer
}

func tables() application.Tables {
	return application.Tables{Work: work(), Shows: work().Direct().Shows, Areas: oneArea{}, Door: application.Door{Work: work(), Sales: work().Sales()}, Identifiers: identifiers, Limiter: allowAll{}, Clock: system.Clock{}}
}

func TestShowSurvivesTheRoundTrip(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	stored, err := work().Direct().Shows.Find(t.Context(), timeline.ShowID)
	if err != nil {
		t.Fatal(err)
	}
	if stored.TotalDuration() != timeline.TotalDuration() || !stored.StartsAt.Equal(timeline.StartsAt) || stored.Scenes["moonlit_wharf"] != timeline.Scenes["moonlit_wharf"] {
		t.Errorf("stored %+v", stored)
	}
	for _, unknown := range []string{identifiers.NewID(), "not-an-identifier"} {
		if _, err := work().Direct().Shows.Find(t.Context(), unknown); !errors.Is(err, application.ErrShowNotFound) {
			t.Errorf("%q: %v", unknown, err)
		}
	}
}

func TestOnlyOneOfManyWritersWins(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	changed, err := timeline.Cancel()
	if err != nil {
		t.Fatal(err)
	}
	var winners atomic.Int32
	var waitGroup sync.WaitGroup
	for range testConnections {
		waitGroup.Go(func() {
			err := work().Run(t.Context(), func(ctx context.Context, stores application.Stores) error {
				return stores.Shows.Save(ctx, changed, application.EventCancelled)
			})
			if err == nil {
				winners.Add(1)
			} else if !errors.Is(err, application.ErrRevisionConflict) {
				t.Error(err)
			}
		})
	}
	waitGroup.Wait()
	if winners.Load() != 1 {
		t.Errorf("%d writers won", winners.Load())
	}
}

func TestAChairIsNeverSharedUnderContention(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	host := newGuest(t, "host")
	table, err := tables().Open(t.Context(), host, timeline.ShowID, "near_stage")
	if err != nil || table.Number != 1 || table.ChairOf(host.ID) != 1 {
		t.Fatalf("%+v, %v", table, err)
	}
	var seated, refused atomic.Int32
	var waitGroup sync.WaitGroup
	for index := range 60 {
		visitor := newGuest(t, fmt.Sprintf("guest %d", index))
		waitGroup.Go(func() {
			// Half fight for one chair, half take whatever is free.
			_, err := tables().TakeSeat(t.Context(), visitor, table.ID, table.InviteCode, (index%2)*3)
			switch {
			case err == nil:
				seated.Add(1)
			case errors.Is(err, seating.ErrChairTaken), errors.Is(err, seating.ErrTableFull):
				refused.Add(1)
			default:
				t.Error(err)
			}
		})
	}
	waitGroup.Wait()
	final, err := work().Direct().Tables.Find(t.Context(), table.ID)
	if err != nil || len(final.Seats) != seating.ChairsPerTable || seated.Load() != 3 || refused.Load() != 57 {
		t.Errorf("%d seats, %d seated, %d refused, %v", len(final.Seats), seated.Load(), refused.Load(), err)
	}
	if final.Revision != 4 {
		t.Errorf("four people sat down but the revision is %d", final.Revision)
	}
}

func TestGuestsSwappingTablesDoNotDeadlock(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	first, second := newGuest(t, "first"), newGuest(t, "second")
	tableA, errA := tables().Open(t.Context(), first, timeline.ShowID, "middle")
	tableB, errB := tables().Open(t.Context(), second, timeline.ShowID, "middle")
	if errA != nil || errB != nil {
		t.Fatal(errA, errB)
	}
	var waitGroup sync.WaitGroup
	for _, visitor := range []guest.Guest{first, second} {
		waitGroup.Go(func() {
			for round := range 25 {
				target := []seating.Table{tableA, tableB}[round%2]
				if _, err := tables().TakeSeat(t.Context(), visitor, target.ID, target.InviteCode, 0); err != nil {
					t.Error(err)
				}
			}
		})
	}
	waitGroup.Wait()
	finalA, _ := work().Direct().Tables.Find(t.Context(), tableA.ID)
	finalB, _ := work().Direct().Tables.Find(t.Context(), tableB.ID)
	if len(finalA.Seats)+len(finalB.Seats) != 2 {
		t.Errorf("%d and %d seats for two people", len(finalA.Seats), len(finalB.Seats))
	}
}

func TestATakenChairLeavesTheGuestWhereTheyWere(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	host, visitor := newGuest(t, "host"), newGuest(t, "visitor")
	target, _ := tables().Open(t.Context(), host, timeline.ShowID, "middle")
	own, _ := tables().Open(t.Context(), visitor, timeline.ShowID, "middle")
	if _, err := tables().TakeSeat(t.Context(), visitor, target.ID, target.InviteCode, 1); !errors.Is(err, seating.ErrChairTaken) {
		t.Fatal(err)
	}
	if seatedAt, _ := work().Direct().Tables.SeatedAt(t.Context(), timeline.ShowID, visitor.ID); seatedAt != own.ID {
		t.Errorf("the guest lost their chair, now at %q", seatedAt)
	}
	if _, err := tables().TakeSeat(t.Context(), visitor, target.ID, "wrong code", 2); !errors.Is(err, application.ErrTableNotFound) {
		t.Errorf("without an invitation: %v", err)
	}
}

func TestLeasesMoveOnlyWhenReleasedOrExpired(t *testing.T) {
	one, _ := newShow(t, show.ModeOnce)
	two, _ := newShow(t, show.ModeOnce)
	leases := Leases{pool}
	holds := func(holder string, duration time.Duration, timelines ...show.Timeline) int {
		t.Helper()
		showIDs := []string{}
		for _, timeline := range timelines {
			showIDs = append(showIDs, timeline.ShowID)
		}
		held, err := leases.Hold(t.Context(), showIDs, holder, duration)
		if err != nil {
			t.Fatal(err)
		}
		return len(held)
	}
	if holds("a", time.Minute, one) != 1 || holds("b", time.Minute, one, two) != 1 || holds("a", 50*time.Millisecond, one, two) != 1 {
		t.Fatal("a lease belongs to its first holder, who may renew it")
	}
	time.Sleep(60 * time.Millisecond)
	if holds("b", time.Minute, one, two) != 2 || holds("a", time.Minute, one, two) != 0 {
		t.Fatal("an expired lease must move")
	}
	if err := leases.Release(t.Context(), "b"); err != nil || holds("a", time.Minute, one, two) != 2 {
		t.Fatal("released leases must move at once", err)
	}
}

func TestInstancesShareTheShowsWithoutGettingInEachOthersWay(t *testing.T) {
	const instances, shows = 4, 30
	showIDs := make([]string, shows)
	for index := range showIDs {
		timeline, _ := newShow(t, show.ModeOnce)
		showIDs[index] = timeline.ShowID
	}
	holders := make(chan string, instances*shows)
	var waitGroup sync.WaitGroup
	for instance := range instances {
		waitGroup.Go(func() {
			for range 10 {
				held, err := Leases{pool}.Hold(t.Context(), showIDs, fmt.Sprint(instance), time.Minute)
				if err != nil {
					t.Error(err)
				}
				for _, showID := range held {
					holders <- fmt.Sprint(showID, " ", instance)
				}
			}
		})
	}
	go func() { waitGroup.Wait(); close(holders) }()
	found := map[string]bool{}
	for holder := range holders {
		found[holder] = true
	}
	if len(found) != shows {
		t.Errorf("%d pairs of a show and its holder for %d shows", len(found), shows)
	}
}

type recordingPublisher struct {
	mutex    sync.Mutex
	messages []outbox.Message
	failures int
}

func (publisher *recordingPublisher) Publish(_ context.Context, messages []outbox.Message) error {
	publisher.mutex.Lock()
	defer publisher.mutex.Unlock()
	if publisher.failures > 0 {
		publisher.failures--
		return errors.New("the broker is away")
	}
	publisher.messages = append(publisher.messages, messages...)
	return nil
}

func TestRelaysKeepTheOrderOfEveryKeyThroughFailures(t *testing.T) {
	if _, err := pool.Exec(t.Context(), `TRUNCATE outbox_messages`); err != nil {
		t.Fatal(err)
	}
	for index := range 300 {
		if err := outbox.Write(t.Context(), pool, "topic", fmt.Sprintf("key-%d", index%20), map[string]int{"index": index}); err != nil {
			t.Fatal(err)
		}
	}
	publisher := &recordingPublisher{failures: 5}
	ctx, cancel := context.WithCancel(t.Context())
	var waitGroup sync.WaitGroup
	for range 3 { // three Directors, each with every shard
		delivery := outbox.Delivery{Pool: pool, Publisher: publisher, Logger: slog.New(slog.NewTextHandler(io.Discard, nil)), Bell: outbox.NewBell()}
		waitGroup.Go(func() { _ = delivery.Run(ctx) })
	}
	deadline := time.Now().Add(15 * time.Second)
	for time.Now().Before(deadline) {
		var waiting int
		if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM outbox_messages WHERE published_at IS NULL`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting == 0 {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	cancel()
	waitGroup.Wait()
	if len(publisher.messages) != 300 {
		t.Fatalf("%d messages were sent", len(publisher.messages))
	}
	lastOfKey := map[string]int64{}
	for _, message := range publisher.messages {
		if message.ID <= lastOfKey[message.Key] {
			t.Fatalf("%s went from %d to %d", message.Key, lastOfKey[message.Key], message.ID)
		}
		lastOfKey[message.Key] = message.ID
	}
}

func TestAPageIsRefreshedWithWhatChanged(t *testing.T) {
	if _, err := pool.Exec(t.Context(), `TRUNCATE shows CASCADE`); err != nil {
		t.Fatal(err)
	}
	quiet, changing := showWith(t, show.ModeOnce, time.Now().Add(time.Hour), "/songs/quiet.ogg"), showWith(t, show.ModeOnce, time.Now().Add(2*time.Hour), "/songs/changing.ogg")
	shows := work().Direct().Shows
	before, err := shows.ListScheduled(t.Context(), "")
	if err != nil || len(before.Shows) != 2 {
		t.Fatal(before, err)
	}
	// A mark that only the copy of the caller has shows which ones were sent again.
	const mark = "known"
	for index := range before.Shows {
		before.Shows[index].Title = mark
	}
	if _, err := pool.Exec(t.Context(), `UPDATE shows SET revision = revision + 1 WHERE id = $1`, changing.ShowID); err != nil {
		t.Fatal(err)
	}
	after, err := shows.RefreshScheduled(t.Context(), "", before.Shows)
	if err != nil || len(after.Shows) != 2 {
		t.Fatal(after, err)
	}
	if after.Shows[0].ShowID != quiet.ShowID || after.Shows[0].Title != mark {
		t.Errorf("the quiet show is %q", after.Shows[0].Title)
	}
	if after.Shows[1].ShowID != changing.ShowID || after.Shows[1].Title == mark {
		t.Errorf("the changed show is %q", after.Shows[1].Title)
	}
}

func TestAMessageLeavesRightAfterItsTransaction(t *testing.T) {
	if _, err := pool.Exec(t.Context(), `TRUNCATE outbox_messages`); err != nil {
		t.Fatal(err)
	}
	publisher, bell := &recordingPublisher{}, outbox.NewBell()
	ctx, cancel := context.WithCancel(t.Context())
	var waitGroup sync.WaitGroup
	delivery := outbox.Delivery{Pool: pool, Publisher: publisher, Logger: slog.New(slog.NewTextHandler(io.Discard, nil)), Bell: bell}
	waitGroup.Go(func() { _ = delivery.Run(ctx) })
	defer func() { cancel(); waitGroup.Wait() }()
	sent := func() int {
		publisher.mutex.Lock()
		defer publisher.mutex.Unlock()
		return len(publisher.messages)
	}
	// The relays have looked once, and now wait to be told.
	time.Sleep(300 * time.Millisecond)
	const messages, sweepIsFarAway = 20, time.Second
	startedAt := time.Now()
	for index := range messages {
		if err := bell.Transact(t.Context(), pool, func(transaction pgx.Tx) error {
			return outbox.Write(t.Context(), transaction, "topic", fmt.Sprintf("key-%d", index), index)
		}); err != nil {
			t.Fatal(err)
		}
	}
	for sent() < messages && time.Since(startedAt) < sweepIsFarAway {
		time.Sleep(2 * time.Millisecond)
	}
	if sent() != messages {
		t.Errorf("%d of %d messages left at once", sent(), messages)
	}
}

func TestRolledBackWorkAnnouncesNothing(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	count := func() (count int) {
		_ = pool.QueryRow(t.Context(), `SELECT count(*) FROM outbox_messages`).Scan(&count)
		return count
	}
	before, failure := count(), errors.New("later step failed")
	err := work().Run(t.Context(), func(ctx context.Context, stores application.Stores) error {
		return errors.Join(stores.Announcer.ShowChanged(ctx, timeline), failure)
	})
	if !errors.Is(err, failure) || count() != before {
		t.Errorf("%v, %d messages before and %d after", err, before, count())
	}
}

func TestAnEveningFromRequestToTicketStub(t *testing.T) {
	timeline, wanted := newShow(t, show.ModeOnce)
	visitor := newGuest(t, "visitor")
	if _, err := tables().Open(t.Context(), visitor, timeline.ShowID, "bar_counter"); err != nil {
		t.Fatal(err)
	}
	requests := application.SongRequests{Work: work(), Shows: work().Direct().Shows, Door: application.Door{Work: work(), Sales: work().Sales()}, Limiter: allowAll{}, Clock: system.Clock{}}
	request := application.SongRequest{ShowID: timeline.ShowID, GuestID: visitor.ID, PerformanceID: wanted, DedicationKey: "for_my_friends"}
	for range 2 {
		if err := requests.Put(t.Context(), request); err != nil {
			t.Fatal(err)
		}
	}
	book, err := requests.Book(t.Context(), visitor, timeline.ShowID)
	if err != nil || book.Counts[wanted] != 1 || book.Own == nil || book.ClosesAt.IsZero() {
		t.Fatalf("%+v, %v", book, err)
	}

	clock := stubClock{timeline.StartsAt.Add(30 * time.Second)}
	conductor := application.Conductor{Work: work(), Leases: Leases{pool}, Clock: clock, Logger: slog.New(slog.NewTextHandler(io.Discard, nil)), HolderID: "one"}
	if _, _, err := conductor.Step(t.Context(), timeline.ShowID, map[string]bool{}); err != nil {
		t.Fatal(err)
	}
	conductor.Clock = stubClock{timeline.StartsAt.Add(time.Hour)}
	if _, _, err := conductor.Step(t.Context(), timeline.ShowID, map[string]bool{}); err != nil {
		t.Fatal(err)
	}

	finished, _ := work().Direct().Shows.Find(t.Context(), timeline.ShowID)
	heard := []application.Attendance{}
	for _, segment := range finished.Segments {
		heard = append(heard, application.Attendance{ShowID: timeline.ShowID, GuestID: visitor.ID, SegmentID: segment.ID, PerformanceID: segment.PerformanceID})
	}
	heard = append(heard, application.Attendance{ShowID: timeline.ShowID, GuestID: identifiers.NewID(), SegmentID: "s1", PerformanceID: wanted})
	history := History{Pool: pool, KeepsDiaries: true}
	for range 2 { // Kafka may deliver twice
		if err := history.Record(t.Context(), heard); err != nil {
			t.Fatal(err)
		}
	}
	stubs, err := history.ListFor(t.Context(), visitor.ID)
	if err != nil || len(stubs) != 1 {
		t.Fatalf("%+v, %v", stubs, err)
	}
	stub := stubs[0]
	if !slices.Equal(stub.Songs, []application.HeardSong{{Title: "first"}, {Title: "wanted"}}) || stub.TableNumber != 1 || stub.ChairNumber != 1 || stub.AccentColor == "" || !stub.IsRemembered {
		t.Errorf("%+v", stub)
	}
}

func TestModerationState(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	author, reporter := newGuest(t, "author"), newGuest(t, "reporter")
	useCase := application.Moderation{Work: work(), Limiter: allowAll{}, Clock: system.Clock{}}
	if err := useCase.SetBlocked(t.Context(), reporter.ID, author.ID, true); err != nil {
		t.Fatal(err)
	}
	if err := useCase.SetBlocked(t.Context(), reporter.ID, identifiers.NewID(), true); !errors.Is(err, application.ErrGuestUnknown) {
		t.Errorf("unknown guest: %v", err)
	}
	if err := useCase.Mute(t.Context(), author.ID, time.Hour); err != nil {
		t.Fatal(err)
	}
	stores := work().Direct()
	state, err := stores.Moderation.Load(t.Context(), author.ID)
	if err != nil || !state.IsMuted(time.Now()) || state.Revision != 1 {
		t.Errorf("%+v, %v", state, err)
	}
	pairs, err := stores.Moderation.BlockedPairs(t.Context(), []string{author.ID, reporter.ID})
	if err != nil || !slices.Equal(pairs, [][2]string{{reporter.ID, author.ID}}) {
		t.Errorf("%v, %v", pairs, err)
	}
	message := application.ReportedMessage{MessageID: "m", ShowID: timeline.ShowID, AuthorID: author.ID, Text: "text"}
	for range 2 {
		if err := stores.Moderation.InsertReport(t.Context(), application.Report{ReporterID: reporter.ID, Reason: "insult", Message: message}, time.Now()); err != nil {
			t.Fatal(err)
		}
	}
	if count, err := stores.Moderation.CountRecentReporters(t.Context(), author.ID, time.Now().Add(-time.Minute)); err != nil || count != 1 {
		t.Errorf("%d reporters, %v", count, err)
	}
	if reports, err := stores.Moderation.ListReports(t.Context(), timeline.ShowID); err != nil || len(reports) != 1 || reports[0].Message.Text != "text" {
		t.Errorf("%+v, %v", reports, err)
	}
}

func TestForgettingAGuestRemovesEverythingAboutThem(t *testing.T) {
	timeline, wanted := newShow(t, show.ModeLoop)
	visitor := newGuest(t, "visitor")
	if _, err := tables().Open(t.Context(), visitor, timeline.ShowID, "middle"); err != nil {
		t.Fatal(err)
	}
	longAgo := time.Now().AddDate(-2, 0, 0)
	stores := work().Direct()
	if err := errors.Join(
		stores.Guests.MarkSeen(t.Context(), visitor.ID, longAgo),
		(History{Pool: pool, KeepsDiaries: true}).Record(t.Context(), []application.Attendance{{ShowID: timeline.ShowID, GuestID: visitor.ID, SegmentID: "s1", PerformanceID: wanted}}),
	); err != nil {
		t.Fatal(err)
	}
	tidy(t, time.Now())
	var left int
	if err := pool.QueryRow(t.Context(),
		`SELECT (SELECT count(*) FROM guests WHERE id = $1) + (SELECT count(*) FROM seat_assignments WHERE guest_id = $1) + (SELECT count(*) FROM attendances WHERE guest_id = $1) + (SELECT count(*) FROM heard_songs WHERE guest_id = $1)`, visitor.ID).Scan(&left); err != nil || left != 0 {
		t.Errorf("%d rows are left, %v", left, err)
	}
}

func TestOldEventsForgetTheirTimelineAndNothingElse(t *testing.T) {
	recent, _ := newShow(t, show.ModeOnce)
	old, _ := newShow(t, show.ModeOnce)
	if _, err := pool.Exec(t.Context(), `UPDATE show_events SET created_at = now() - interval '31 days' WHERE show_id = $1`, old.ShowID); err != nil {
		t.Fatal(err)
	}
	tidy(t, time.Now())
	for showID, expected := range map[string]int{old.ShowID: 0, recent.ShowID: 1} {
		var events, copies int
		if err := pool.QueryRow(t.Context(), `SELECT count(*), count(timeline) FROM show_events WHERE show_id = $1`, showID).Scan(&events, &copies); err != nil || events != 1 || copies != expected {
			t.Errorf("%d events with %d copies instead of %d, %v", events, copies, expected, err)
		}
	}
	if timeline, err := work().Direct().Shows.Find(t.Context(), old.ShowID); err != nil || timeline.Revision != old.Revision || len(timeline.Performances) != len(old.Performances) {
		t.Errorf("the show itself is as before: %v", err)
	}
}

func TestTheCalendarHasNoLastPageUntilItEnds(t *testing.T) {
	made := map[string]bool{}
	for range maximumListedShows + 5 {
		timeline, _ := newShow(t, show.ModeOnce)
		made[timeline.ShowID] = true
	}
	seen, last, pages := map[string]bool{}, "", 0
	for hasMore := true; hasMore; pages++ {
		page, err := work().Direct().Shows.ListScheduled(t.Context(), last)
		if err != nil || len(page.Shows) > maximumListedShows {
			t.Fatalf("%d shows, %v", len(page.Shows), err)
		}
		for _, timeline := range page.Shows {
			if seen[timeline.ShowID] {
				t.Fatal("a show is listed twice")
			}
			seen[timeline.ShowID], last = true, timeline.ShowID
			delete(made, timeline.ShowID)
		}
		hasMore = page.HasMore
	}
	if len(made) != 0 || pages < 2 {
		t.Errorf("%d shows are missing in %d pages", len(made), pages)
	}
}

func TestAClosedLoopIsRetiredAfterAWhile(t *testing.T) {
	timeline, _ := newShow(t, show.ModeLoop)
	isConducted := func(closedBefore time.Time) bool {
		conducted, err := work().Direct().Shows.ListConducted(t.Context(), time.Now(), closedBefore)
		if err != nil {
			t.Fatal(err)
		}
		return slices.Contains(conducted, application.ConductedShow{ShowID: timeline.ShowID, Revision: 2})
	}
	later := time.Now().Add(time.Hour)
	if isConducted(later) {
		t.Fatal("an open room needs no conductor")
	}
	if _, err := (application.ChangeShow{Work: work(), Clock: system.Clock{}}).Cancel(t.Context(), timeline.ShowID); err != nil {
		t.Fatal(err)
	}
	if isConducted(time.Now().Add(-time.Hour)) || !isConducted(later) {
		t.Error("a closed room is conducted once it has been closed long enough")
	}
	seatChange := tables()
	if _, err := seatChange.Open(t.Context(), newGuest(t, "late"), timeline.ShowID, "middle"); !errors.Is(err, application.ErrShowOver) {
		t.Errorf("a closed room has no new tables: %v", err)
	}
}

func TestLeavingASeat(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	host, stranger := newGuest(t, "host"), newGuest(t, "stranger")
	table, err := tables().Open(t.Context(), host, timeline.ShowID, "middle")
	if err != nil {
		t.Fatal(err)
	}
	announced := func() (count int) {
		if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM outbox_messages`).Scan(&count); err != nil {
			t.Fatal(err)
		}
		return count
	}
	before := announced()
	if err := tables().LeaveSeat(t.Context(), stranger, table.ID); err != nil || announced() != before {
		t.Errorf("a stranger changes nothing: %v", err)
	}
	afterTheShow := tables()
	afterTheShow.Clock = stubClock{timeline.EndsAt()}
	if err := afterTheShow.LeaveSeat(t.Context(), host, table.ID); !errors.Is(err, application.ErrShowOver) {
		t.Errorf("the seat belongs to the ticket stub: %v", err)
	}
	if err := tables().LeaveSeat(t.Context(), host, table.ID); err != nil || announced() == before {
		t.Errorf("the host may leave: %v", err)
	}
}

func TestOperationsAreReadable(t *testing.T) {
	newShow(t, show.ModeLoop)
	operations, err := ReadOperations(t.Context(), pool)
	if err != nil || len(operations.Shows) == 0 {
		t.Errorf("%+v, %v", operations, err)
	}
}
