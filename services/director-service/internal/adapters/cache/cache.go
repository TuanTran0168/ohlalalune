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
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/season"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/theme"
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

// GetWhen loads once more when the value that is kept is not good enough.
func (loader *Loader[Value]) GetWhen(ctx context.Context, key string, isGood func(Value) bool) (Value, error) {
	value, err := loader.Get(ctx, key)
	if err != nil || isGood(value) {
		return value, err
	}
	loader.dropUnless(key, isGood)
	return loader.Get(ctx, key)
}

// dropUnless leaves what another caller has loaded in the meantime.
func (loader *Loader[Value]) dropUnless(key string, isGood func(Value) bool) {
	loader.mutex.Lock()
	defer loader.mutex.Unlock()
	if !isGood(loader.entries[key].value) {
		delete(loader.entries, key)
	}
}

func (loader *Loader[Value]) find(key string) (value Value, isFresh bool) {
	loader.mutex.RLock()
	defer loader.mutex.RUnlock()
	found, exists := loader.entries[key]
	return found.value, exists && time.Now().Before(found.expiresAt)
}

// last is the newest value there was, however old.
func (loader *Loader[Value]) last(key string) Value {
	loader.mutex.RLock()
	defer loader.mutex.RUnlock()
	return loader.entries[key].value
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

// Seasons holds the one answer that every page asks for.
type Seasons struct{ switches *Loader[season.Switches] }

func NewSeasons(source application.SeasonSwitchReader) Seasons {
	return Seasons{NewLoader(func(ctx context.Context, _ string) (season.Switches, error) { return source.ReadSwitches(ctx) })}
}

func (seasons Seasons) ReadSwitches(ctx context.Context) (season.Switches, error) {
	return seasons.switches.Get(ctx, "")
}

// Themes holds the other answer that every page asks for.
type Themes struct{ changes *Loader[theme.Changes] }

func NewThemes(source application.ThemeReader) Themes {
	return Themes{NewLoader(func(ctx context.Context, since string) (theme.Changes, error) {
		from, err := time.Parse(time.RFC3339, since)
		if err != nil {
			return nil, err
		}
		return source.ReadChanges(ctx, from)
	})}
}

// ReadChanges rounds down to the hour, because every caller asks from another moment.
func (themes Themes) ReadChanges(ctx context.Context, since time.Time) (theme.Changes, error) {
	return themes.changes.Get(ctx, since.Truncate(time.Hour).Format(time.RFC3339))
}

// ShowSource is the part of application.ShowStore that is read through the cache.
type ShowSource interface {
	Find(ctx context.Context, showID string) (show.Timeline, error)
	RefreshScheduled(ctx context.Context, afterShowID string, known []show.Timeline) (application.ShowPage, error)
}

type Shows struct {
	single *Loader[show.Timeline]
	pages  *Loader[application.ShowPage]
}

// NewShows wraps a reader. Callers must treat the timelines as read-only, which
// the domain does: every change works on a copy.
func NewShows(source ShowSource) *Shows {
	shows := &Shows{single: NewLoader(source.Find)}
	shows.pages = NewLoader(func(ctx context.Context, afterShowID string) (application.ShowPage, error) {
		return source.RefreshScheduled(ctx, afterShowID, shows.pages.last(afterShowID).Shows)
	})
	return shows
}

func (shows *Shows) Find(ctx context.Context, showID string) (show.Timeline, error) {
	return shows.single.Get(ctx, showID)
}

func (shows *Shows) FindSince(ctx context.Context, showID string, revision int64) (show.Timeline, error) {
	return shows.single.GetWhen(ctx, showID, func(timeline show.Timeline) bool { return timeline.Revision >= revision })
}

func (shows *Shows) ListScheduled(ctx context.Context, afterShowID string) (application.ShowPage, error) {
	return shows.pages.Get(ctx, afterShowID)
}

// Rooms answers everybody who looks at the songs of a room right after it changed.
type Rooms struct {
	single *Loader[application.OpenRoom]
}

func NewRooms(load func(ctx context.Context, showID string) (application.OpenRoom, error)) *Rooms {
	return &Rooms{NewLoader(load)}
}

func (rooms *Rooms) FindSince(ctx context.Context, showID string, revision int64) (application.OpenRoom, error) {
	return rooms.single.GetWhen(ctx, showID, func(room application.OpenRoom) bool { return room.Timeline.Revision >= revision })
}
