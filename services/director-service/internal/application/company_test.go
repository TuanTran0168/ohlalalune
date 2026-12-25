package application

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

// lounge is a music room seen from outside: who is in it, and what they did.
type lounge struct {
	RoomStore
	mutex    sync.Mutex
	seats    int
	isClosed bool
	isDown   bool
	people   int
	playing  PlayingNow
	inside   map[*loungeVisit]string
	gestures map[company.Gesture]int
	said     []string
}

type loungeVisit struct {
	lounge *lounge
	news   chan RoomNews
	isGone chan struct{}
	leave  func()
}

func (lounge *lounge) ListWithCompany(context.Context) ([]ConductedShow, error) {
	lounge.mutex.Lock()
	defer lounge.mutex.Unlock()
	if lounge.seats == 0 || lounge.isClosed {
		return nil, nil
	}
	return []ConductedShow{{ShowID: "show", Revision: int64(lounge.seats)}}, nil
}

func (lounge *lounge) Find(context.Context, string) (OpenRoom, error) {
	lounge.mutex.Lock()
	defer lounge.mutex.Unlock()
	if lounge.isClosed {
		return OpenRoom{}, ErrRoomNotFound
	}
	return OpenRoom{CompanySeats: lounge.seats}, nil
}

func (lounge *lounge) SaveCompany(_ context.Context, _ string, seats int) error {
	lounge.seats = seats
	return nil
}

func (lounge *lounge) Enter(_ context.Context, _, _ int, admissionToken string) (RoomVisit, error) {
	lounge.mutex.Lock()
	defer lounge.mutex.Unlock()
	if lounge.isDown {
		return nil, errors.New("nobody answers")
	}
	visit := &loungeVisit{lounge: lounge, news: make(chan RoomNews, 100), isGone: make(chan struct{})}
	visit.leave = sync.OnceFunc(func() { close(visit.isGone) })
	lounge.inside[visit] = admissionToken
	playing := lounge.playing
	visit.news <- RoomNews{Playing: &playing}
	lounge.tellAudience()
	return visit, nil
}

func (lounge *lounge) tell(news RoomNews) {
	for visit := range lounge.inside {
		visit.news <- news
	}
}

func (lounge *lounge) tellAudience() {
	lounge.tell(RoomNews{Audience: &Audience{Total: lounge.people + len(lounge.inside), Companions: len(lounge.inside)}})
}

// happens changes the room and gives everybody time to react.
func (lounge *lounge) happens(wait time.Duration, change func()) {
	lounge.mutex.Lock()
	change()
	lounge.mutex.Unlock()
	time.Sleep(wait)
	synctest.Wait()
}

func (lounge *lounge) guests() int {
	lounge.mutex.Lock()
	defer lounge.mutex.Unlock()
	return len(lounge.inside)
}

func (visit *loungeVisit) Listen(ctx context.Context) (RoomNews, error) {
	select {
	case <-ctx.Done():
		return RoomNews{}, ctx.Err()
	case <-visit.isGone:
		return RoomNews{}, errors.New("the connection was lost")
	case news := <-visit.news:
		return news, nil
	}
}

func (visit *loungeVisit) Gesture(_ context.Context, gesture company.Gesture) error {
	visit.lounge.mutex.Lock()
	defer visit.lounge.mutex.Unlock()
	visit.lounge.gestures[gesture]++
	return nil
}

func (visit *loungeVisit) Say(_ context.Context, text string) error {
	visit.lounge.mutex.Lock()
	defer visit.lounge.mutex.Unlock()
	visit.lounge.said = append(visit.lounge.said, text)
	return nil
}

func (visit *loungeVisit) Leave() {
	visit.leave()
	visit.lounge.mutex.Lock()
	defer visit.lounge.mutex.Unlock()
	delete(visit.lounge.inside, visit)
}

type loungeWork struct {
	UnitOfWork
	rooms *lounge
}

func (work loungeWork) Direct() Stores { return Stores{Rooms: work.rooms} }

type allLeases struct{ released []string }

func (*allLeases) Hold(_ context.Context, showIDs []string, _ string, _ time.Duration) ([]string, error) {
	return showIDs, nil
}

func (leases *allLeases) Release(_ context.Context, holderID string) error {
	leases.released = append(leases.released, holderID)
	return nil
}

type realClock struct{}

func (realClock) Now() time.Time { return time.Now() }

type oneArea struct{}

func (oneArea) Assign(context.Context, string, string) string { return "area-1" }

type readableTokens struct{}

func (readableTokens) Sign(admission Admission) (string, error) {
	return fmt.Sprintf("%s in %s, companion %t, chat %t", admission.DisplayName, admission.AreaID, admission.IsCompanion, admission.CanChat), nil
}

type counting struct {
	IdentifierGenerator
	last int
}

func (counting *counting) NewID() string {
	counting.last++
	return fmt.Sprint("companion-", counting.last)
}

type plainScript struct{}

func (plainScript) Name(guest int) string { return fmt.Sprint("guest ", guest) }

func (plainScript) Cast() company.Cast {
	counts := map[company.Topic]int{}
	for _, topic := range company.Topics {
		counts[topic] = 3
	}
	return company.Cast{Voices: []company.Voice{company.VoiceWarm}, Lines: map[company.Voice]map[company.Topic]int{company.VoiceWarm: counts}}
}

func (plainScript) Line(_ int, topic company.Topic, _ int, songTitle string) string {
	return string(topic) + " " + songTitle
}

func (plainScript) Understand(text string) company.Meaning { return company.Meaning(text) }

type sameTimeline struct {
	ShowReader
	timeline show.Timeline
}

func (reader sameTimeline) Find(context.Context, string) (show.Timeline, error) {
	return reader.timeline, nil
}

func withCompany(t *testing.T, test func(t *testing.T, room *lounge, goHome func())) {
	synctest.Test(t, func(t *testing.T) {
		room := &lounge{
			seats: 6, inside: map[*loungeVisit]string{}, gestures: map[company.Gesture]int{},
			playing: PlayingNow{SegmentID: "s1", Kind: show.SegmentSong, PerformanceID: "first"},
		}
		leases := &allLeases{}
		host := Host{
			Work: loungeWork{rooms: room}, Shows: sameTimeline{timeline: evening()}, Leases: leases, Areas: oneArea{}, Signer: readableTokens{},
			Eligibility: guest.InvitedTalk{}, Door: room, Script: plainScript{}, Identifiers: &counting{}, Clock: realClock{},
			Logger: slog.New(slog.DiscardHandler), HolderID: "director-1",
		}
		ctx, cancel := context.WithCancel(t.Context())
		isOver := make(chan struct{})
		go func() {
			defer close(isOver)
			_ = host.Run(ctx)
		}()
		goHome := func() {
			cancel()
			<-isOver
			if guests := room.guests(); guests != 0 || !slices.Equal(leases.released, []string{"director-1/company"}) {
				t.Errorf("%d guests stayed, released %v", guests, leases.released)
			}
		}
		time.Sleep(15 * time.Second)
		synctest.Wait()
		test(t, room, goHome)
		goHome()
	})
}

func TestSimulatedGuestsFillTheRoomAndGiveWayToPeople(t *testing.T) {
	withCompany(t, func(t *testing.T, room *lounge, _ func()) {
		if guests := room.guests(); guests != 6 {
			t.Fatalf("%d guests came", guests)
		}
		tokens := slices.Sorted(maps.Values(room.inside))
		if tokens[0] != "guest 0 in area-1, companion true, chat true" {
			t.Errorf("admitted with %q", tokens[0])
		}
		expect := func(what string, guests int) {
			t.Helper()
			if here := room.guests(); here != guests {
				t.Errorf("%s: %d simulated guests", what, here)
			}
		}
		room.happens(20*time.Second, func() { room.people = 4; room.tellAudience() })
		expect("four people came", 2)
		room.happens(20*time.Second, func() { room.people = 30; room.tellAudience() })
		expect("a crowd came", 1)
		room.happens(20*time.Second, func() { room.people = 0; room.tellAudience() })
		expect("everybody went home", 6)
		room.happens(20*time.Second, func() { room.seats = 10 })
		expect("more seats", 10)
		room.happens(20*time.Second, func() { room.seats = 0 })
		expect("switched off", 0)
	})
}

func TestSimulatedGuestsClapAndAnswerButDoNotTalkAlone(t *testing.T) {
	withCompany(t, func(t *testing.T, room *lounge, _ func()) {
		ended := PlayingNow{SegmentID: "s2", Kind: show.SegmentInterlude}
		room.happens(20*time.Second, func() { room.tell(RoomNews{Playing: &ended}) })
		if room.gestures[company.Clap] < 8 || room.gestures[company.TossFlower] != 1 {
			t.Errorf("after a song: %v", room.gestures)
		}
		if len(room.said) > 0 {
			t.Errorf("said to nobody: %v", room.said)
		}
		again := PlayingNow{SegmentID: "s3", Kind: show.SegmentSong, PerformanceID: "first"}
		room.happens(20*time.Second, func() { room.people = 1; room.tellAudience(); room.tell(RoomNews{Playing: &again}) })
		if len(room.said) == 0 || !strings.HasPrefix(room.said[0], "welcome") {
			t.Errorf("said to somebody who came: %v", room.said)
		}
		room.said = nil
		room.happens(6*time.Second, func() { room.tell(RoomNews{Said: "song_name"}) })
		if !slices.Equal(room.said, []string{"song_name first"}) {
			t.Errorf("answered %v", room.said)
		}
	})
}

func TestSimulatedGuestsComeBackAfterAnOutage(t *testing.T) {
	withCompany(t, func(t *testing.T, room *lounge, _ func()) {
		room.happens(time.Minute, func() {
			room.isDown = true
			for visit := range room.inside {
				visit.leave()
			}
		})
		if guests := room.guests(); guests != 0 {
			t.Fatalf("%d guests are in a room that is down", guests)
		}
		room.happens(time.Minute, func() { room.isDown = false })
		if guests := room.guests(); guests != 6 {
			t.Errorf("%d guests came back", guests)
		}
		room.happens(20*time.Second, func() { room.isClosed = true })
		if guests := room.guests(); guests != 0 {
			t.Errorf("%d guests sit in a closed room", guests)
		}
	})
}

func TestOnlyAHouseWithCompanyCanInviteIt(t *testing.T) {
	member := staff.Member{ID: "m", Role: staff.RoleManager}
	if err := (Rooms{}).InviteCompany(t.Context(), member, "show", 5); !errors.Is(err, ErrNoCompany) {
		t.Errorf("without a host: %v", err)
	}
	if err := (Rooms{OffersCompany: true}).InviteCompany(t.Context(), member, "show", company.MaximumSeats+1); !errors.Is(err, company.ErrInvalidSeats) {
		t.Errorf("too many: %v", err)
	}
}
