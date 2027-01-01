package postgres

import (
	"context"
	"errors"
	"path"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const linkedSong = "https://songs.example/one"

// jukebox stands for every place with music.
type jukebox struct{}

func (jukebox) Read(_ context.Context, link string) (application.LinkedTrack, error) {
	if !strings.HasPrefix(link, "https://songs.example/") {
		return application.LinkedTrack{}, application.ErrUnknownLink
	}
	return application.LinkedTrack{Provider: "vimeo", Title: "First — bản mới", Artist: "Somebody", Source: show.Source{Kind: show.SourceEmbedded, Provider: "vimeo", TrackID: "1"}}, nil
}

func guestSongs(now time.Time) application.GuestSongs {
	return application.GuestSongs{
		Work: work(), Rooms: freshRooms{}, Door: application.Door{Work: work(), Sales: work().Sales()}, Links: jukebox{},
		Identifiers: identifiers, Limiter: allowAll{}, Clock: stubClock{now},
	}
}

type freshRooms struct{}

func (freshRooms) FindSince(ctx context.Context, showID string, _ int64) (application.OpenRoom, error) {
	return work().Direct().Rooms.Find(ctx, showID)
}

// newRoom is open since now, and plays two songs of a minute.
func newRoom(t *testing.T) (timeline show.Timeline, now time.Time) {
	t.Helper()
	timeline, _ = newShow(t, show.ModeLoop)
	t.Cleanup(func() { closeRoom(t, timeline.ShowID) })
	return timeline, timeline.StartsAt.Add(10 * time.Second)
}

func songIn(t *testing.T, timeline show.Timeline, title string) application.AskedSong {
	t.Helper()
	for performanceID, performance := range timeline.Performances {
		if performance.Title == title {
			return application.AskedSong{PerformanceID: performanceID}
		}
	}
	t.Fatalf("the room has no song %q", title)
	return application.AskedSong{}
}

func TestAGuestHearsTheSongTheyAskedFor(t *testing.T) {
	timeline, now := newRoom(t)
	visitor, other, songs := newGuest(t, "visitor"), newGuest(t, "other"), guestSongs(now)
	accepted, err := songs.Ask(t.Context(), visitor, timeline.ShowID, application.AskedSong{Link: linkedSong, Duration: 2 * time.Minute})
	if err != nil {
		t.Fatal(err)
	}
	if wait := accepted.StartsAt.Sub(now); wait <= 0 || wait > 2*time.Minute || accepted.Revision != timeline.Revision+1 {
		t.Errorf("it begins in %v, revision %d", wait, accepted.Revision)
	}
	stored, err := work().Direct().Shows.Find(t.Context(), timeline.ShowID)
	if err != nil {
		t.Fatal(err)
	}
	if on := stored.Resolve(accepted.StartsAt).Current; stored.Performances[on.PerformanceID].Title != "First — bản mới" {
		t.Errorf("the room plays %+v", on)
	}
	for _, guest := range []struct {
		isMine bool
		book   func() (application.GuestSongBook, error)
	}{
		{true, func() (application.GuestSongBook, error) { return songs.Book(t.Context(), visitor, timeline.ShowID, 0) }},
		{false, func() (application.GuestSongBook, error) { return songs.Book(t.Context(), other, timeline.ShowID, 0) }},
	} {
		book, err := guest.book()
		if err != nil || len(book.Queue) != 1 || book.Queue[0].IsMine != guest.isMine || len(book.Songs) != 2 || !book.TakesGuestSongs || !book.TakesLinks {
			t.Errorf("the book says %+v, %v", book, err)
		}
	}
	for asked, want := range map[application.AskedSong]error{
		songIn(t, timeline, "second"):                  application.ErrGuestHasSong,
		{Link: linkedSong, Duration: 2 * time.Minute}:  show.ErrAlreadyWaiting,
		{Link: linkedSong, Duration: 11 * time.Minute}: show.ErrSongLength,
		{Link: linkedSong}:                             show.ErrSongLength,
		{Link: "https://elsewhere.example/one"}:        application.ErrUnknownLink,
		{PerformanceID: identifiers.NewID()}:           application.ErrSongNotInTheRoom,
	} {
		if _, err := songs.Ask(t.Context(), visitor, timeline.ShowID, asked); !errors.Is(err, want) {
			t.Errorf("%+v: %v, want %v", asked, err, want)
		}
	}
	evening, _ := newShow(t, show.ModeOnce)
	if _, err := songs.Ask(t.Context(), visitor, evening.ShowID, songIn(t, timeline, "first")); !errors.Is(err, application.ErrRoomNotFound) {
		t.Errorf("an evening has request slips instead: %v", err)
	}
}

func TestOnlyWhoAskedTakesASongBack(t *testing.T) {
	timeline, now := newRoom(t)
	visitor, other, songs := newGuest(t, "visitor"), newGuest(t, "other"), guestSongs(now)
	accepted, err := songs.Ask(t.Context(), visitor, timeline.ShowID, songIn(t, timeline, "first"))
	if err != nil {
		t.Fatal(err)
	}
	if err := songs.TakeBack(t.Context(), other, timeline.ShowID, accepted.RequestID); !errors.Is(err, application.ErrNotYourSong) {
		t.Errorf("another guest: %v", err)
	}
	if err := songs.TakeBack(t.Context(), visitor, timeline.ShowID, accepted.RequestID); err != nil {
		t.Error(err)
	}
	if err := songs.TakeBack(t.Context(), visitor, timeline.ShowID, accepted.RequestID); !errors.Is(err, show.ErrNoSuchGuestSong) {
		t.Errorf("a second time: %v", err)
	}
	if _, err := songs.Ask(t.Context(), visitor, timeline.ShowID, songIn(t, timeline, "second")); err != nil {
		t.Errorf("the place in the queue is free again: %v", err)
	}
}

func TestManyGuestsAskAtTheSameMoment(t *testing.T) {
	timeline, now := newRoom(t)
	songs := guestSongs(now)
	songs.Links = everySong{}
	var accepted, refused atomic.Int32
	var waitGroup sync.WaitGroup
	for range show.MaximumWaiting + 5 {
		visitor := newGuest(t, "visitor")
		waitGroup.Go(func() {
			switch _, err := songs.Ask(t.Context(), visitor, timeline.ShowID, application.AskedSong{Link: "https://songs.example/" + visitor.ID, Duration: time.Minute}); {
			case err == nil:
				accepted.Add(1)
			case errors.Is(err, show.ErrQueueFull):
				refused.Add(1)
			default:
				t.Error(err)
			}
		})
	}
	waitGroup.Wait()
	if accepted.Load() != show.MaximumWaiting || refused.Load() != 5 {
		t.Errorf("%d accepted, %d refused", accepted.Load(), refused.Load())
	}
	room, err := work().Direct().Rooms.Find(t.Context(), timeline.ShowID)
	if err != nil || len(room.Timeline.WaitingGuestSongs(now)) != show.MaximumWaiting || room.House == nil || len(room.House.Segments) != len(timeline.Segments) {
		t.Errorf("the room has %+v, %v", room.Timeline.Segments, err)
	}
}

// everySong is another song for every link.
type everySong struct{}

func (everySong) Read(_ context.Context, link string) (application.LinkedTrack, error) {
	return application.LinkedTrack{Provider: "vimeo", Title: link, Artist: "x", Source: show.Source{Kind: show.SourceEmbedded, Provider: "vimeo", TrackID: path.Base(link)}}, nil
}

func TestTheStaffDecideWhatARoomTakes(t *testing.T) {
	timeline, now := newRoom(t)
	visitor, member, songs := newGuest(t, "visitor"), newManager(t), guestSongs(now)
	asked := application.AskedSong{Link: linkedSong, Duration: time.Minute}
	if err := songs.Switch(t.Context(), member, timeline.ShowID, application.GuestSongSwitches{TakesGuestSongs: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := songs.Ask(t.Context(), visitor, timeline.ShowID, asked); !errors.Is(err, application.ErrLinksClosed) {
		t.Errorf("without links: %v", err)
	}
	accepted, err := songs.Ask(t.Context(), visitor, timeline.ShowID, songIn(t, timeline, "first"))
	if err != nil {
		t.Fatal(err)
	}
	if err := songs.Switch(t.Context(), member, timeline.ShowID, application.GuestSongSwitches{}); err != nil {
		t.Fatal(err)
	}
	if _, err := songs.Ask(t.Context(), newGuest(t, "other"), timeline.ShowID, songIn(t, timeline, "second")); !errors.Is(err, application.ErrGuestSongsClosed) {
		t.Errorf("without requests: %v", err)
	}
	during := guestSongs(accepted.StartsAt.Add(5 * time.Second))
	if err := during.Remove(t.Context(), member, timeline.ShowID, accepted.RequestID); err != nil {
		t.Fatal(err)
	}
	stored, err := work().Direct().Shows.Find(t.Context(), timeline.ShowID)
	if err != nil {
		t.Fatal(err)
	}
	if on := stored.Resolve(accepted.StartsAt.Add(5 * time.Second)).Current; on.EndsAt.Sub(accepted.StartsAt) != 5*time.Second+show.SkipFade {
		t.Errorf("the song ends after %v", on.EndsAt.Sub(accepted.StartsAt))
	}
}

func TestARoomReturnsToTheRoundOfTheHouse(t *testing.T) {
	timeline, now := newRoom(t)
	accepted, err := guestSongs(now).Ask(t.Context(), newGuest(t, "visitor"), timeline.ShowID, application.AskedSong{Link: linkedSong, Duration: time.Minute})
	if err != nil {
		t.Fatal(err)
	}
	segments := func(at time.Time) int {
		t.Helper()
		if err := guestSongs(at).ReturnRooms(t.Context()); err != nil {
			t.Fatal(err)
		}
		room, err := work().Direct().Rooms.Find(t.Context(), timeline.ShowID)
		if err != nil {
			t.Fatal(err)
		}
		if (room.House == nil) != (len(room.Timeline.Segments) == len(timeline.Segments)) {
			t.Errorf("the house is kept: %t, with %d segments", room.House != nil, len(room.Timeline.Segments))
		}
		return len(room.Timeline.Segments)
	}
	if segments(now) == len(timeline.Segments) {
		t.Error("the song of the guest is gone before it was heard")
	}
	if segments(accepted.StartsAt.Add(70*time.Second)) != len(timeline.Segments) {
		t.Error("the song of the guest stays for ever")
	}
}

func TestANewListOfSongsKeepsTheQueue(t *testing.T) {
	member, shelf, now := newManager(t), newShelf(), moment()
	stays, comes := newReadyRecording(t, shelf), newReadyRecording(t, shelf)
	opened, err := rooms(now).Open(t.Context(), member, roomDraft(stays.ID))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { closeRoom(t, opened.ShowID) })
	accepted, err := guestSongs(now).Ask(t.Context(), newGuest(t, "visitor"), opened.ShowID, application.AskedSong{Link: linkedSong, Duration: time.Minute})
	if err != nil {
		t.Fatal(err)
	}
	// The staff still see the list as they opened it: a guest did not change it.
	changed, err := rooms(now).Change(t.Context(), member, opened.ShowID, opened.Revision, roomDraft(stays.ID, comes.ID))
	if err != nil {
		t.Fatal(err)
	}
	if waiting := changed.WaitingGuestSongs(now); len(waiting) != 1 || waiting[0].RequestID != accepted.RequestID {
		t.Errorf("the queue is %+v", waiting)
	}
	room, err := work().Direct().Rooms.Find(t.Context(), opened.ShowID)
	if err != nil || room.House == nil || len(room.House.Performances) != 2 || room.Revision != opened.Revision+1 {
		t.Errorf("the room returns to %+v, %v", room.House, err)
	}
}
