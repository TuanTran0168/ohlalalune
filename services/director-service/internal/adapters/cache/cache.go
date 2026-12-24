// Package cache answers the questions every guest asks at the same moment with
// one trip to the database.
package cache

import (
	"context"
	"errors"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

const (
	Lifetime       = time.Second
	loadTimeout    = 3 * time.Second
	maximumEntries = 10_000
)

// Loader keeps values for a moment and lets concurrent callers share one load.
type Loader[Value any] struct {
	load    func(ctx context.Context, key string) (Value, error)
	flights singleflight.Group
	mutex   sync.RWMutex
	entries map[string]entry[Value]
}

type entry[Value any] struct {
	value     Value
	expiresAt time.Time
}

func NewLoader[Value any](load func(ctx context.Context, key string) (Value, error)) *Loader[Value] {
	return &Loader[Value]{load: load, entries: map[string]entry[Value]{}}
}

func (loader *Loader[Value]) Get(ctx context.Context, key string) (Value, error) {
	if value, isFresh := loader.find(key); isFresh {
		return value, nil
	}
	result := loader.flights.DoChan(key, func() (any, error) {
		// Somebody else's load may have ended since this caller looked.
		if value, isFresh := loader.find(key); isFresh {
			return value, nil
		}
		// The first caller may leave, but the others still need the answer.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), loadTimeout)
		defer cancel()
		value, err := loader.load(ctx, key)
		if err == nil {
			loader.keep(key, value)
		}
		return value, err
	})
	select {
	case <-ctx.Done():
		var nothing Value
		return nothing, ctx.Err()
	case answer := <-result:
		value, _ := answer.Val.(Value)
		return value, answer.Err
	}
}

func (loader *Loader[Value]) find(key string) (value Value, isFresh bool) {
	loader.mutex.RLock()
	defer loader.mutex.RUnlock()
	found, exists := loader.entries[key]
	return found.value, exists && time.Now().Before(found.expiresAt)
}

func (loader *Loader[Value]) keep(key string, value Value) {
	loader.mutex.Lock()
	defer loader.mutex.Unlock()
	if len(loader.entries) >= maximumEntries {
		clear(loader.entries)
	}
	loader.entries[key] = entry[Value]{value: value, expiresAt: time.Now().Add(Lifetime)}
}

type Sales struct {
	single *Loader[saleAnswer]
	list   *Loader[map[string]ticketing.Sale]
}

// saleAnswer also remembers that a show sells no tickets: that is the answer
// for most shows, and every guest at the door asks.
type saleAnswer struct {
	sale   ticketing.Sale
	exists bool
}

func NewSales(source application.SaleReader) *Sales {
	return &Sales{
		single: NewLoader(func(ctx context.Context, showID string) (saleAnswer, error) {
			sale, err := source.FindSale(ctx, showID)
			if errors.Is(err, ticketing.ErrNoSale) {
				return saleAnswer{}, nil
			}
			return saleAnswer{sale, err == nil}, err
		}),
		list: NewLoader(func(ctx context.Context, _ string) (map[string]ticketing.Sale, error) { return source.ListSales(ctx) }),
	}
}

func (sales *Sales) FindSale(ctx context.Context, showID string) (ticketing.Sale, error) {
	answer, err := sales.single.Get(ctx, showID)
	if err == nil && !answer.exists {
		err = ticketing.ErrNoSale
	}
	return answer.sale, err
}

func (sales *Sales) ListSales(ctx context.Context) (map[string]ticketing.Sale, error) {
	return sales.list.Get(ctx, "")
}

type Shows struct {
	single *Loader[show.Timeline]
	list   *Loader[[]show.Timeline]
}

// NewShows wraps a reader. Callers must treat the timelines as read-only, which
// the domain does: every change works on a copy.
func NewShows(source application.ShowReader) *Shows {
	return &Shows{
		single: NewLoader(source.Find),
		list:   NewLoader(func(ctx context.Context, _ string) ([]show.Timeline, error) { return source.ListScheduled(ctx) }),
	}
}

func (shows *Shows) Find(ctx context.Context, showID string) (show.Timeline, error) {
	return shows.single.Get(ctx, showID)
}

func (shows *Shows) ListScheduled(ctx context.Context) ([]show.Timeline, error) {
	return shows.list.Get(ctx, "")
}
