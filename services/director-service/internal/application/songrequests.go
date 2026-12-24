package application

import (
	"context"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/songrequest"
)

var limitSongRequests = RateLimit{Action: "song-request", Count: 10, Per: time.Minute}

type SongRequests struct {
	Work    UnitOfWork
	Shows   ShowReader
	Door    Door
	Limiter RateLimiter
	Clock   Clock
}

type RequestBook struct {
	Songs    []RequestableSong
	Counts   map[string]int
	Own      *SongRequest
	ClosesAt time.Time // zero when requests are closed
}

func (requests SongRequests) Book(ctx context.Context, visitor guest.Guest, showID string) (RequestBook, error) {
	timeline, err := requests.Shows.Find(ctx, showID)
	if err != nil {
		return RequestBook{}, err
	}
	if err := requests.Door.Check(ctx, showID, visitor.ID); err != nil {
		return RequestBook{}, err
	}
	stores := requests.Work.Direct()
	songs, err := stores.Shows.ListRequestable(ctx, showID)
	if err != nil {
		return RequestBook{}, err
	}
	songs = slices.DeleteFunc(songs, func(song RequestableSong) bool { return timeline.Performs(song.PerformanceID) })
	tallies, err := stores.SongRequests.Tally(ctx, showID)
	if err != nil {
		return RequestBook{}, err
	}
	book := RequestBook{Songs: songs, Counts: map[string]int{}}
	for _, tally := range tallies {
		book.Counts[tally.PerformanceID] = tally.Count
	}
	own, exists, err := stores.SongRequests.Find(ctx, showID, visitor.ID)
	if err != nil {
		return RequestBook{}, err
	}
	if exists {
		book.Own = &own
	}
	if slotStartsAt, isOpen := timeline.NextRequestSlot(requests.Clock.Now()); isOpen {
		book.ClosesAt = slotStartsAt
	}
	return book, nil
}

func (requests SongRequests) Put(ctx context.Context, request SongRequest) error {
	if err := songrequest.CheckDedication(request.DedicationKey); err != nil {
		return err
	}
	if !requests.Limiter.Allow(ctx, limitSongRequests, request.GuestID) {
		return ErrRateLimited
	}
	timeline, err := requests.Shows.Find(ctx, request.ShowID)
	if err != nil {
		return err
	}
	if err := requests.Door.Check(ctx, request.ShowID, request.GuestID); err != nil {
		return err
	}
	now := requests.Clock.Now()
	if _, isOpen := timeline.NextRequestSlot(now); !isOpen {
		return songrequest.ErrRequestsClosed
	}
	stores := requests.Work.Direct()
	songs, err := stores.Shows.ListRequestable(ctx, request.ShowID)
	if err != nil {
		return err
	}
	isKnown := slices.ContainsFunc(songs, func(song RequestableSong) bool { return song.PerformanceID == request.PerformanceID })
	if !isKnown || timeline.Performs(request.PerformanceID) {
		return songrequest.ErrNotRequestable
	}
	return stores.SongRequests.Put(ctx, request, now)
}
