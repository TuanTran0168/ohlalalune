package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

var (
	ErrSongNotFound      = errors.New("this song is not part of the show")
	ErrTooManyFavourites = errors.New("no more songs can be kept")

	limitFavourites = RateLimit{Action: "favourite-song", Count: 60, Per: time.Minute}
)

// FavouriteSong keeps the title it had when the guest liked it.
type FavouriteSong struct {
	ID     string
	Key    string
	Title  string
	Artist string
}

// Whereabouts is a show that has not ended and plays the song.
type Whereabouts struct {
	SongKey string
	ShowID  string
}

type FavouriteStore interface {
	// Put returns ErrTooManyFavourites when the guest has that many others.
	Put(ctx context.Context, guestID string, song FavouriteSong, now time.Time, most int) (favouriteID string, err error)
	Remove(ctx context.Context, guestID, favouriteID string) error
	// ListFor returns the newest first.
	ListFor(ctx context.Context, guestID string) ([]FavouriteSong, error)
	// ListWhereabouts names, for each song, every always-open room and the first evenings.
	ListWhereabouts(ctx context.Context, guestID string) ([]Whereabouts, error)
}

// Hearing is a chance to hear a song.
type Hearing struct {
	ShowID    string
	ShowTitle string
	Mode      show.Mode
	At        time.Time // is over while the song is on stage
}

type ListedFavourite struct {
	FavouriteSong
	Next *Hearing // nil when no show has it
}

// Favourites is private to each guest: nobody else sees or counts it.
type Favourites struct {
	Work    UnitOfWork
	Shows   RevisionReader
	Limiter RateLimiter
	Clock   Clock
}

func (favourites Favourites) List(ctx context.Context, visitor guest.Guest) ([]ListedFavourite, error) {
	store := favourites.Work.Direct().Favourites
	songs, err := store.ListFor(ctx, visitor.ID)
	if err != nil {
		return nil, err
	}
	whereabouts, err := store.ListWhereabouts(ctx, visitor.ID)
	if err != nil {
		return nil, err
	}
	next, err := favourites.nextHearings(ctx, whereabouts)
	if err != nil {
		return nil, err
	}
	listed := make([]ListedFavourite, len(songs))
	for index, song := range songs {
		listed[index].FavouriteSong = song
		if hearing, isPlayed := next[song.Key]; isPlayed {
			listed[index].Next = &hearing
		}
	}
	return listed, nil
}

func (favourites Favourites) nextHearings(ctx context.Context, whereabouts []Whereabouts) (map[string]Hearing, error) {
	now, timelines, next := favourites.Clock.Now(), map[string]show.Timeline{}, map[string]Hearing{}
	for _, place := range whereabouts {
		timeline, isRead := timelines[place.ShowID]
		if !isRead {
			var err error
			if timeline, err = favourites.Shows.Find(ctx, place.ShowID); err != nil {
				return nil, err
			}
			timelines[place.ShowID] = timeline
		}
		at, isPlayed := timeline.NextHearing(place.SongKey, now)
		if best, isKnown := next[place.SongKey]; isPlayed && (!isKnown || at.Before(best.At)) {
			next[place.SongKey] = Hearing{timeline.ShowID, timeline.Title, timeline.Mode, at}
		}
	}
	return next, nil
}

// InShow finds the favourites of a guest among the songs of one show, as they
// are since a revision.
func (favourites Favourites) InShow(ctx context.Context, visitor guest.Guest, showID string, revision int64) (byPerformance map[string]string, err error) {
	timeline, err := favourites.Shows.FindSince(ctx, showID, revision)
	if err != nil {
		return nil, err
	}
	songs, err := favourites.Work.Direct().Favourites.ListFor(ctx, visitor.ID)
	if err != nil {
		return nil, err
	}
	known := map[string]string{}
	for _, song := range songs {
		known[song.Key] = song.ID
	}
	byPerformance = map[string]string{}
	for performanceID, performance := range timeline.Performances {
		if favouriteID, isLiked := known[performance.Source.SongKey()]; isLiked {
			byPerformance[performanceID] = favouriteID
		}
	}
	return byPerformance, nil
}

func (favourites Favourites) Like(ctx context.Context, visitor guest.Guest, showID, performanceID string) (favouriteID string, err error) {
	if !favourites.Limiter.Allow(ctx, limitFavourites, visitor.ID) {
		return "", ErrRateLimited
	}
	timeline, err := favourites.Shows.Find(ctx, showID)
	if err != nil {
		return "", err
	}
	performance, exists := timeline.Performances[performanceID]
	if !exists { // the song may have come into the show a moment ago
		if timeline, err = favourites.Shows.FindSince(ctx, showID, timeline.Revision+1); err != nil {
			return "", err
		}
		performance, exists = timeline.Performances[performanceID]
	}
	if !exists {
		return "", ErrSongNotFound
	}
	song := FavouriteSong{Key: performance.Source.SongKey(), Title: performance.Title, Artist: performance.Artist}
	return favourites.Work.Direct().Favourites.Put(ctx, visitor.ID, song, favourites.Clock.Now(), show.MaximumFavourites)
}

func (favourites Favourites) Drop(ctx context.Context, visitor guest.Guest, favouriteID string) error {
	return favourites.Work.Direct().Favourites.Remove(ctx, visitor.ID, favouriteID)
}
