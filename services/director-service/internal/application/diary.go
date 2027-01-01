package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// mostDiarySongs is more than anybody scrolls through.
const mostDiarySongs = 200

var (
	ErrNotInDiary = errors.New("this song is not in the diary")

	limitDiary = RateLimit{Action: "listening-diary", Count: 60, Per: time.Minute}
)

// DiarySong keeps what the song and the show were called when it was heard last.
type DiarySong struct {
	ID        string
	Key       string
	Title     string
	Artist    string
	ShowTitle string
	HeardAt   time.Time
	Times     int
}

// DiaryStore reads and clears. What is heard comes in with the attendance.
type DiaryStore interface {
	IsKept(ctx context.Context, guestID string) (bool, error)
	Keep(ctx context.Context, guestID string, isKept bool) error
	// ListFor returns what was heard last first.
	ListFor(ctx context.Context, guestID string, most int) ([]DiarySong, error)
	// Find returns ErrNotInDiary when the guest has no such song.
	Find(ctx context.Context, guestID, songID string) (DiarySong, error)
	Remove(ctx context.Context, guestID, songID string) error
	Clear(ctx context.Context, guestID string) error
}

type ListedDiarySong struct {
	DiarySong
	FavouriteID string   // empty when the guest does not like it
	Next        *Hearing // nil when no show has it
}

type Diary struct {
	IsKept bool
	Songs  []ListedDiarySong
}

// ListeningDiary tells a guest what they have heard. Nobody else sees it.
type ListeningDiary struct {
	Work    UnitOfWork
	Shows   RevisionReader
	Limiter RateLimiter
	Clock   Clock
	// IsOffered is false in a house that keeps no diaries.
	IsOffered bool
}

func (diary ListeningDiary) Read(ctx context.Context, visitor guest.Guest) (Diary, error) {
	stores := diary.Work.Direct()
	isKept, err := stores.Diary.IsKept(ctx, visitor.ID)
	if err != nil {
		return Diary{}, err
	}
	songs, err := stores.Diary.ListFor(ctx, visitor.ID, mostDiarySongs)
	if err != nil {
		return Diary{}, err
	}
	favourites, err := stores.Favourites.ListFor(ctx, visitor.ID)
	if err != nil {
		return Diary{}, err
	}
	liked := map[string]string{}
	for _, favourite := range favourites {
		liked[favourite.Key] = favourite.ID
	}
	keys := make([]string, len(songs))
	for index, song := range songs {
		keys[index] = song.Key
	}
	next, err := nextHearings(ctx, stores.Songs, diary.Shows, keys, diary.Clock.Now())
	if err != nil {
		return Diary{}, err
	}
	listed := make([]ListedDiarySong, len(songs))
	for index, song := range songs {
		listed[index] = ListedDiarySong{DiarySong: song, FavouriteID: liked[song.Key], Next: next[song.Key]}
	}
	return Diary{isKept, listed}, nil
}

func (diary ListeningDiary) Keep(ctx context.Context, visitor guest.Guest, isKept bool) error {
	return diary.change(ctx, visitor, func(stores Stores) error { return stores.Diary.Keep(ctx, visitor.ID, isKept) })
}

func (diary ListeningDiary) Remove(ctx context.Context, visitor guest.Guest, songID string) error {
	return diary.change(ctx, visitor, func(stores Stores) error { return stores.Diary.Remove(ctx, visitor.ID, songID) })
}

func (diary ListeningDiary) Clear(ctx context.Context, visitor guest.Guest) error {
	return diary.change(ctx, visitor, func(stores Stores) error { return stores.Diary.Clear(ctx, visitor.ID) })
}

// Like needs no show that still plays the song: the diary knows which one it was.
func (diary ListeningDiary) Like(ctx context.Context, visitor guest.Guest, songID string) (favouriteID string, err error) {
	err = diary.change(ctx, visitor, func(stores Stores) error {
		song, err := stores.Diary.Find(ctx, visitor.ID, songID)
		if err != nil {
			return err
		}
		liked := FavouriteSong{Key: song.Key, Title: song.Title, Artist: song.Artist}
		favouriteID, err = stores.Favourites.Put(ctx, visitor.ID, liked, diary.Clock.Now(), show.MaximumFavourites)
		return err
	})
	return favouriteID, err
}

func (diary ListeningDiary) change(ctx context.Context, visitor guest.Guest, work func(Stores) error) error {
	if !diary.Limiter.Allow(ctx, limitDiary, visitor.ID) {
		return ErrRateLimited
	}
	return work(diary.Work.Direct())
}
