package application

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	// comeOrGoEvery lets simulated guests arrive one after the other.
	comeOrGoEvery = time.Second
	clapEvery     = 330 * time.Millisecond
	knockLimit    = 10 * time.Second
	actLimit      = 5 * time.Second
	roomNewsQueue = 256
	companyHolder = "/company"
)

// RoomNews is what one guest noticed in the room. Only what is set has happened.
type RoomNews struct {
	Playing  *PlayingNow
	Audience *Audience
	// Said is what a person wrote. It is never kept and never logged.
	Said string
}

type PlayingNow struct {
	SegmentID     string
	Kind          show.SegmentKind
	PerformanceID string
}

type Audience struct{ Total, Companions int }

func (audience Audience) People() int { return max(0, audience.Total-audience.Companions) }

// RoomVisit is one guest inside a room. Listen is called by one goroutine, the
// others may be called at any time.
type RoomVisit interface {
	Listen(ctx context.Context) (RoomNews, error)
	Gesture(ctx context.Context, gesture company.Gesture) error
	Say(ctx context.Context, text string) error
	Leave()
}

// RoomDoor returns when the guest is inside.
type RoomDoor interface {
	Enter(ctx context.Context, guest, attempt int, admissionToken string) (RoomVisit, error)
}

// Script holds everything simulated guests say and understand.
type Script interface {
	Name(guest int) string
	Cast() company.Cast
	// Line is empty when it needs a title and there is none.
	Line(guest int, topic company.Topic, line int, songTitle string) string
	Understand(text string) company.Meaning
}

// Host keeps simulated guests in the music rooms that want them.
type Host struct {
	Work        UnitOfWork
	Shows       ShowReader
	Leases      LeaseStore
	Areas       AreaAllocator
	Signer      AdmissionSigner
	Eligibility guest.ChatEligibility
	Door        RoomDoor
	Script      Script
	Identifiers IdentifierGenerator
	Clock       Clock
	Logger      *slog.Logger
	HolderID    string
}

func (host Host) Run(ctx context.Context) error {
	return watch{
		Leases: host.Leases, Logger: host.Logger, HolderID: host.HolderID + companyHolder,
		List: func(ctx context.Context) ([]ConductedShow, error) {
			return host.Work.Direct().Rooms.ListWithCompany(ctx)
		},
		Attend: host.entertain,
	}.run(ctx)
}

func (host Host) entertain(ctx context.Context, showID string, hasChanged <-chan struct{}) {
	ctx, sendHome := context.WithCancel(ctx)
	room := &hostedRoom{
		host: host, showID: showID, party: company.NewParty(uint64(host.Clock.Now().UnixNano()), host.Script.Cast()),
		news: make(chan companionNews, roomNewsQueue), inside: map[int]RoomVisit{},
	}
	defer room.everybody.Wait()
	defer sendHome()
	ticker := time.NewTicker(comeOrGoEvery)
	defer ticker.Stop()
	mustReadSeats := true
	for {
		if mustReadSeats {
			seats, err := host.seatsOf(ctx, showID)
			if errors.Is(err, ErrRoomNotFound) {
				return
			}
			// Another try follows with the next tick; until then the old number holds.
			if err == nil {
				room.seats, mustReadSeats = seats, false
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-hasChanged:
			mustReadSeats = true
		case news := <-room.news:
			room.hear(ctx, news)
		case <-ticker.C:
			room.comeOrGo(ctx)
			room.perform(ctx, room.party.Idle(host.Clock.Now()))
		}
	}
}

func (host Host) seatsOf(ctx context.Context, showID string) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, actLimit)
	defer cancel()
	room, err := host.Work.Direct().Rooms.Find(ctx, showID)
	return room.CompanySeats, err
}

// hostedRoom belongs to the goroutine that hosts the room.
type hostedRoom struct {
	host       Host
	showID     string
	party      *company.Party
	seats      int
	companions []companion
	inside     map[int]RoomVisit
	news       chan companionNews
	everybody  sync.WaitGroup

	segmentID string
	songTitle string
}

type companion struct {
	guestID string
	leave   context.CancelFunc
}

// companionNews is what one simulated guest noticed.
type companionNews struct {
	guest   int
	guestID string
	visit   RoomVisit
	kind    companionNewsKind
	RoomNews
}

type companionNewsKind int

const (
	companionHeard companionNewsKind = iota
	companionEntered
	companionLeft
)

// comeOrGo moves one guest at a time, so that the room fills like a real one.
func (room *hostedRoom) comeOrGo(ctx context.Context) {
	wanted, here := company.Wanted(room.seats, room.party.People()), len(room.companions)
	switch {
	case here < wanted:
		ctx, leave := context.WithCancel(ctx)
		newcomer := companion{guestID: room.host.Identifiers.NewID(), leave: leave}
		room.companions = append(room.companions, newcomer)
		room.everybody.Go(func() { room.attend(ctx, here, newcomer.guestID) })
	case here > wanted:
		last := here - 1
		room.companions[last].leave()
		room.companions = room.companions[:last]
		delete(room.inside, last)
		room.party.Leaves(last)
	}
}

func (room *hostedRoom) hear(ctx context.Context, news companionNews) {
	if news.guest >= len(room.companions) || room.companions[news.guest].guestID != news.guestID {
		return // this guest was sent home in the meantime
	}
	now := room.host.Clock.Now()
	switch news.kind {
	case companionEntered:
		room.inside[news.guest] = news.visit
		room.perform(ctx, room.party.Enters(news.guest))
	case companionLeft:
		delete(room.inside, news.guest)
		room.party.Leaves(news.guest)
	case companionHeard:
		// All of them hear the same. One listens for everybody.
		if news.guest != room.listener() {
			return
		}
		if news.Playing != nil {
			room.perform(ctx, room.follow(ctx, *news.Playing, now))
		}
		if news.Audience != nil {
			room.perform(ctx, room.party.PeopleAre(news.Audience.People(), now))
		}
		if news.Said != "" {
			room.perform(ctx, room.party.PersonSays(room.host.Script.Understand(news.Said), now))
		}
	}
}

func (room *hostedRoom) listener() int {
	listener := company.MaximumSeats
	for guest := range room.inside {
		listener = min(listener, guest)
	}
	return listener
}

func (room *hostedRoom) follow(ctx context.Context, playing PlayingNow, now time.Time) []company.Act {
	if playing.SegmentID == room.segmentID {
		return nil
	}
	isFirst := room.segmentID == ""
	room.segmentID = playing.SegmentID
	if playing.Kind == show.SegmentSong {
		room.songTitle = room.titleOf(ctx, playing.PerformanceID)
		return room.party.SongStarts(now)
	}
	if isFirst {
		return nil // nobody heard the song before
	}
	return room.party.SongEnds(now)
}

func (room *hostedRoom) titleOf(ctx context.Context, performanceID string) string {
	ctx, cancel := context.WithTimeout(ctx, actLimit)
	defer cancel()
	timeline, err := room.host.Shows.Find(ctx, room.showID)
	if err != nil {
		return ""
	}
	return timeline.Performances[performanceID].Title
}

func (room *hostedRoom) perform(ctx context.Context, acts []company.Act) {
	for _, act := range acts {
		visit, isInside := room.inside[act.Guest]
		if !isInside {
			continue
		}
		if act.Topic == "" {
			room.everybody.Go(func() { gesture(ctx, visit, act) })
		} else if text := room.host.Script.Line(act.Guest, act.Topic, act.Line, room.songTitle); text != "" {
			room.everybody.Go(func() { say(ctx, visit, act.After, text) })
		}
	}
}

// gesture gives up silently: a guest who has left claps no more.
func gesture(ctx context.Context, visit RoomVisit, act company.Act) {
	wait := act.After
	for range act.Times {
		if !sleep(ctx, wait) || !try(ctx, func(ctx context.Context) error { return visit.Gesture(ctx, act.Gesture) }) {
			return
		}
		wait = clapEvery
	}
}

func say(ctx context.Context, visit RoomVisit, after time.Duration, text string) {
	if sleep(ctx, after) {
		try(ctx, func(ctx context.Context) error { return visit.Say(ctx, text) })
	}
}

func try(ctx context.Context, act func(ctx context.Context) error) bool {
	ctx, cancel := context.WithTimeout(ctx, actLimit)
	defer cancel()
	return act(ctx) == nil
}

func sleep(ctx context.Context, duration time.Duration) bool {
	timer := time.NewTimer(duration)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

// attend brings one guest into the room again and again until it is sent home.
func (room *hostedRoom) attend(ctx context.Context, guest int, guestID string) {
	failures := 0
	for attempt := 0; ctx.Err() == nil; attempt++ {
		wasInside, err := room.visit(ctx, guest, attempt, guestID)
		if ctx.Err() != nil {
			return
		}
		if wasInside {
			failures = 0
		}
		if guest == 0 && failures == 0 { // one line for the whole company
			room.host.Logger.Warn("simulated guests lost their room", "showId", room.showID, "error", err)
		}
		sleep(ctx, company.WaitBefore(failures, guest))
		failures++
	}
}

func (room *hostedRoom) visit(ctx context.Context, guest, attempt int, guestID string) (wasInside bool, err error) {
	visit, err := room.enter(ctx, guest, attempt, guestID)
	if err != nil {
		return false, err
	}
	defer visit.Leave()
	room.tell(ctx, companionNews{guest: guest, guestID: guestID, visit: visit, kind: companionEntered})
	defer room.tell(ctx, companionNews{guest: guest, guestID: guestID, visit: visit, kind: companionLeft})
	for {
		news, err := visit.Listen(ctx)
		if err != nil {
			return true, err
		}
		room.tell(ctx, companionNews{guest: guest, guestID: guestID, visit: visit, RoomNews: news})
	}
}

func (room *hostedRoom) tell(ctx context.Context, news companionNews) {
	select {
	case <-ctx.Done():
	case room.news <- news:
	}
}

func (room *hostedRoom) enter(ctx context.Context, guestNumber, attempt int, guestID string) (RoomVisit, error) {
	ctx, cancel := context.WithTimeout(ctx, knockLimit)
	defer cancel()
	now := room.host.Clock.Now()
	token, err := room.host.Signer.Sign(Admission{
		ShowID: room.showID, GuestID: guestID, DisplayName: room.host.Script.Name(guestNumber),
		AreaID: room.host.Areas.Assign(ctx, room.showID, guestID),
		// Where people may not talk, nobody talks.
		CanChat:     room.host.Eligibility.MayTalk(guest.Guest{ID: guestID, IsInvited: true}),
		IsCompanion: true, IssuedAt: now, ExpiresAt: now.Add(admissionToLoop),
	})
	if err != nil {
		return nil, err
	}
	return room.host.Door.Enter(ctx, guestNumber, attempt, token)
}
