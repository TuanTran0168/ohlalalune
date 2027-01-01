package application

import (
	"context"
	"errors"
	"maps"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

const (
	actionRemoveGuestSong  = "guest_song_removed"
	actionSwitchGuestSongs = "guest_songs_switched"
)

var (
	limitGuestSongs = RateLimit{Action: "guest-song", Count: 10, Per: time.Minute}
	// Without this limit the house could be used to question the providers.
	limitLinks = RateLimit{Action: "guest-song-link", Count: 20, Per: time.Minute, RefusesWhenUnsure: true}
)

// RoomReader may be a second out of date, but never older than the revision.
type RoomReader interface {
	FindSince(ctx context.Context, showID string, revision int64) (OpenRoom, error)
}

// GuestSongs lets the people in a room that is open around the clock choose what
// comes next. Nobody has to be there for it: a wish is written into the running
// order at the moment it is made.
type GuestSongs struct {
	Work        UnitOfWork
	Rooms       RoomReader
	Door        Door
	Links       LinkReader
	Identifiers IdentifierGenerator
	Limiter     RateLimiter
	Clock       Clock
}

type RoomSong struct {
	PerformanceID string
	Performance   show.Performance
}

type QueuedSong struct {
	show.PlannedGuestSong
	IsMine bool
}

type GuestSongBook struct {
	GuestSongSwitches
	Songs []RoomSong
	Queue []QueuedSong
}

// Found is what a link leads to.
type Found struct {
	LinkedTrack
	// Similar are songs of the room with that name.
	Similar []RoomSong
}

// AskedSong is either a song of the room or a link. The length is what the
// player of the provider told the browser, for providers that do not tell it us.
type AskedSong struct {
	PerformanceID string
	Link          string
	Duration      time.Duration
}

type AcceptedSong struct {
	RequestID string
	StartsAt  time.Time
	Revision  int64
}

func (songs GuestSongs) Book(ctx context.Context, visitor guest.Guest, showID string, revision int64) (GuestSongBook, error) {
	room, err := songs.Rooms.FindSince(ctx, showID, revision)
	if err != nil {
		return GuestSongBook{}, err
	}
	if err := songs.Door.Check(ctx, showID, visitor.ID); err != nil {
		return GuestSongBook{}, err
	}
	book := GuestSongBook{GuestSongSwitches: room.Switches, Songs: room.songs()}
	ahead := room.Timeline.GuestSongsAhead(songs.Clock.Now())
	if len(ahead) == 0 {
		return book, nil
	}
	own, err := songs.Work.Direct().GuestSongs.ListOwn(ctx, showID, visitor.ID)
	if err != nil {
		return GuestSongBook{}, err
	}
	for _, song := range ahead {
		book.Queue = append(book.Queue, QueuedSong{song, slices.Contains(own, song.RequestID)})
	}
	return book, nil
}

// LookUp tells what a link leads to, before anybody asks for it.
func (songs GuestSongs) LookUp(ctx context.Context, visitor guest.Guest, showID, link string) (Found, error) {
	room, err := songs.Rooms.FindSince(ctx, showID, 0)
	if err != nil {
		return Found{}, err
	}
	if err := songs.Door.Check(ctx, showID, visitor.ID); err != nil {
		return Found{}, err
	}
	track, err := songs.describe(ctx, visitor, room.Switches, link)
	if err != nil {
		return Found{}, err
	}
	found := Found{LinkedTrack: track}
	for _, song := range room.songs() {
		if show.AreTitlesAlike(song.Performance.Title, track.Title) {
			found.Similar = append(found.Similar, song)
		}
	}
	return found, nil
}

func (songs GuestSongs) describe(ctx context.Context, visitor guest.Guest, switches GuestSongSwitches, link string) (LinkedTrack, error) {
	if err := switches.allow(true); err != nil {
		return LinkedTrack{}, err
	}
	if !songs.Limiter.Allow(ctx, limitLinks, visitor.ID) {
		return LinkedTrack{}, ErrRateLimited
	}
	return songs.Links.Read(ctx, link)
}

func (switches GuestSongSwitches) allow(isLink bool) error {
	if !switches.TakesGuestSongs {
		return ErrGuestSongsClosed
	}
	if isLink && !switches.TakesLinks {
		return ErrLinksClosed
	}
	return nil
}

func (songs GuestSongs) Ask(ctx context.Context, visitor guest.Guest, showID string, asked AskedSong) (AcceptedSong, error) {
	if !songs.Limiter.Allow(ctx, limitGuestSongs, visitor.ID) {
		return AcceptedSong{}, ErrRateLimited
	}
	if err := songs.Door.Check(ctx, showID, visitor.ID); err != nil {
		return AcceptedSong{}, err
	}
	var linked show.Performance
	if asked.Link != "" {
		room, err := songs.Rooms.FindSince(ctx, showID, 0)
		if err != nil {
			return AcceptedSong{}, err
		}
		// Asked again, because what the browser was told may have been changed there.
		track, err := songs.describe(ctx, visitor, room.Switches, asked.Link)
		if err != nil {
			return AcceptedSong{}, err
		}
		if linked, err = track.perform(asked.Duration); err != nil {
			return AcceptedSong{}, err
		}
	}
	planned := AcceptedSong{RequestID: songs.Identifiers.NewID()}
	changed, err := songs.change(ctx, showID, func(ctx context.Context, stores Stores, room OpenRoom, now time.Time) (show.Timeline, []show.GuestSong, error) {
		song, err := songs.choose(room, asked, linked)
		if err != nil {
			return show.Timeline{}, nil, err
		}
		song.RequestID = planned.RequestID
		ahead, waiting := room.Timeline.GuestSongsAhead(now), room.Timeline.WaitingGuestSongs(now)
		if len(waiting) >= show.MaximumWaiting {
			return show.Timeline{}, nil, show.ErrQueueFull
		}
		own, err := stores.GuestSongs.ListOwn(ctx, showID, visitor.ID)
		if err != nil {
			return show.Timeline{}, nil, err
		}
		for _, other := range ahead {
			if other.Performance.Source.SongKey() == song.Performance.Source.SongKey() {
				return show.Timeline{}, nil, show.ErrAlreadyWaiting
			}
		}
		if slices.ContainsFunc(waiting, func(other show.GuestSong) bool { return slices.Contains(own, other.RequestID) }) {
			return show.Timeline{}, nil, ErrGuestHasSong
		}
		return room.Timeline, append(waiting, song), stores.GuestSongs.Insert(ctx, GuestSongOwner{planned.RequestID, showID, visitor.ID}, now)
	})
	if err != nil {
		return AcceptedSong{}, err
	}
	planned.Revision = changed.Revision
	for _, song := range changed.GuestSongsAhead(songs.Clock.Now()) {
		if song.RequestID == planned.RequestID {
			planned.StartsAt = song.StartsAt
		}
	}
	return planned, nil
}

func (songs GuestSongs) choose(room OpenRoom, asked AskedSong, linked show.Performance) (show.GuestSong, error) {
	if err := room.Switches.allow(asked.Link != ""); err != nil {
		return show.GuestSong{}, err
	}
	song := show.GuestSong{PerformanceID: asked.PerformanceID, Performance: linked}
	if asked.Link != "" {
		song.PerformanceID = songs.Identifiers.NewID()
	} else {
		performance, isKnown := room.house().SongOf(asked.PerformanceID)
		if !isKnown {
			return show.GuestSong{}, ErrSongNotInTheRoom
		}
		song.Performance = performance
	}
	return song, song.Check()
}

// TakeBack is for a guest who changed their mind before the song began.
func (songs GuestSongs) TakeBack(ctx context.Context, visitor guest.Guest, showID, requestID string) error {
	own, err := songs.Work.Direct().GuestSongs.ListOwn(ctx, showID, visitor.ID)
	if err != nil {
		return err
	}
	if !slices.Contains(own, requestID) {
		return ErrNotYourSong
	}
	_, err = songs.change(ctx, showID, func(_ context.Context, _ Stores, room OpenRoom, now time.Time) (show.Timeline, []show.GuestSong, error) {
		waiting, isWaiting := without(room.Timeline.WaitingGuestSongs(now), requestID)
		if !isWaiting {
			return show.Timeline{}, nil, show.ErrNoSuchGuestSong
		}
		return room.Timeline, waiting, nil
	})
	return err
}

// Remove is for the staff, who may also end a song that is being played.
func (songs GuestSongs) Remove(ctx context.Context, member staff.Member, showID, requestID string) error {
	_, err := songs.change(ctx, showID, func(ctx context.Context, stores Stores, room OpenRoom, now time.Time) (show.Timeline, []show.GuestSong, error) {
		ahead := room.Timeline.GuestSongsAhead(now)
		index := slices.IndexFunc(ahead, func(song show.PlannedGuestSong) bool { return song.RequestID == requestID })
		if index < 0 {
			return show.Timeline{}, nil, show.ErrNoSuchGuestSong
		}
		waiting, _ := without(room.Timeline.WaitingGuestSongs(now), requestID)
		err := writeDown(ctx, stores, now, member, actionRemoveGuestSong, showID, map[string]any{"title": room.Timeline.Title, "song": ahead[index].Performance.Title})
		return room.Timeline.EndGuestSong(requestID, now), waiting, err
	})
	return err
}

func (songs GuestSongs) Switch(ctx context.Context, member staff.Member, showID string, switches GuestSongSwitches) error {
	return songs.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		room, err := stores.Rooms.Find(ctx, showID)
		if err != nil {
			return err
		}
		if err := stores.Rooms.SaveGuestSongSwitches(ctx, showID, switches); err != nil {
			return err
		}
		details := map[string]any{"title": room.Timeline.Title, "takesGuestSongs": switches.TakesGuestSongs, "takesLinks": switches.TakesLinks}
		return writeDown(ctx, stores, songs.Clock.Now(), member, actionSwitchGuestSongs, showID, details)
	})
}

// ReturnRooms gives rooms whose wishes were all heard the round they had before.
func (songs GuestSongs) ReturnRooms(ctx context.Context) error {
	open, err := songs.Work.Direct().Rooms.List(ctx)
	for _, room := range open {
		if room.House == nil {
			continue
		}
		returnErr := songs.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
			if err := stores.Rooms.Lock(ctx, room.ShowID); err != nil {
				return err
			}
			room, err := stores.Rooms.Find(ctx, room.ShowID)
			if err != nil || room.House == nil {
				return err
			}
			back, isBack := room.Timeline.BackToHouse(*room.House, songs.Clock.Now())
			if !isBack {
				return nil // the next time, when the house is at the same place again
			}
			return saveServed(ctx, stores, back, nil)
		})
		err = errors.Join(err, returnErr)
	}
	return err
}

// plan decides which wishes wait from now on, and what is on stage.
type plan func(ctx context.Context, stores Stores, room OpenRoom, now time.Time) (onStage show.Timeline, waiting []show.GuestSong, err error)

// change lets two guests who ask together wait for each other: to them it is no
// reason to fail.
func (songs GuestSongs) change(ctx context.Context, showID string, plan plan) (changed show.Timeline, err error) {
	err = songs.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Rooms.Lock(ctx, showID); err != nil {
			return err
		}
		room, err := stores.Rooms.Find(ctx, showID)
		if err != nil {
			return err
		}
		now, house := songs.Clock.Now(), room.house()
		onStage, waiting, err := plan(ctx, stores, room, now)
		if err != nil {
			return err
		}
		if changed, err = onStage.ServeGuests(house, waiting, now); err != nil {
			return err
		}
		return saveServed(ctx, stores, changed, &house)
	})
	return changed, err
}

func saveServed(ctx context.Context, stores Stores, changed show.Timeline, house *show.Timeline) error {
	if err := stores.Shows.Save(ctx, changed, EventGuestSongs); err != nil {
		return err
	}
	if err := stores.Rooms.SaveHouse(ctx, changed.ShowID, house); err != nil {
		return err
	}
	return stores.Announcer.ShowChanged(ctx, changed)
}

func without(waiting []show.GuestSong, requestID string) (rest []show.GuestSong, wasWaiting bool) {
	rest = slices.DeleteFunc(slices.Clone(waiting), func(song show.GuestSong) bool { return song.RequestID == requestID })
	return rest, len(rest) < len(waiting)
}

func (track LinkedTrack) perform(told time.Duration) (show.Performance, error) {
	if !track.IsPlayable() {
		return show.Performance{}, ErrNotPlayable
	}
	if track.Duration == 0 {
		track.Duration = told.Truncate(time.Millisecond)
	}
	wanted := show.Performance{Title: track.Title, Artist: track.Artist, Source: track.Source, Duration: track.Duration}
	if err := (show.GuestSong{Performance: wanted}).Check(); err != nil {
		return show.Performance{}, err // before its light is composed for hours
	}
	return programme.CompileGuestSong(wanted)
}

// songs are what the house plays and may be asked for, by title.
func (room OpenRoom) songs() []RoomSong {
	house := room.house()
	listed := []RoomSong{}
	for _, performanceID := range slices.Sorted(maps.Keys(house.Performances)) {
		performance, isPlayed := house.SongOf(performanceID)
		if isPlayed && (show.GuestSong{Performance: performance}).Check() == nil {
			listed = append(listed, RoomSong{performanceID, performance})
		}
	}
	slices.SortStableFunc(listed, func(one, other RoomSong) int {
		return show.CompareTitles(one.Performance.Title, other.Performance.Title)
	})
	return listed
}
