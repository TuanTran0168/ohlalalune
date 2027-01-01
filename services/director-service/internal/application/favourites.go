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

type FavouriteStore interface {
	// Put returns ErrTooManyFavourites when the guest has that many others.
	Put(ctx context.Context, guestID string, song FavouriteSong, now time.Time, most int) (favouriteID string, err error)
	Remove(ctx context.Context, guestID, favouriteID string) error
	// ListFor returns the newest first.
	ListFor(ctx context.Context, guestID string) ([]FavouriteSong, error)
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
	stores := favourites.Work.Direct()
	songs, err := stores.Favourites.ListFor(ctx, visitor.ID)
	if err != nil {
		return nil, err
	}
	keys := make([]string, len(songs))
	for index, song := range songs {
		keys[index] = song.Key
	}
	next, err := nextHearings(ctx, stores.Songs, favourites.Shows, keys, favourites.Clock.Now())
	if err != nil {
		return nil, err
	}
	listed := make([]ListedFavourite, len(songs))
	for index, song := range songs {
		listed[index] = ListedFavourite{song, next[song.Key]}
	}
	return listed, nil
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
