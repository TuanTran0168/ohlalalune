package resilience

import (
	"context"
	"errors"
	"time"
)

var ErrBulkheadFull = errors.New("too much work of this kind is already running")

// Bulkhead gives one kind of work its own limited number of places, so that a
// rush on it cannot starve the others.
type Bulkhead struct {
	places  chan struct{}
	maxWait time.Duration
}

func NewBulkhead(concurrency int, maxWait time.Duration) *Bulkhead {
	return &Bulkhead{places: make(chan struct{}, concurrency), maxWait: maxWait}
}

// Enter waits a short while for a place. The returned function gives it back.
func (bulkhead *Bulkhead) Enter(ctx context.Context) (leave func(), err error) {
	select {
	case bulkhead.places <- struct{}{}:
		return bulkhead.leave, nil
	default:
	}
	timer := time.NewTimer(bulkhead.maxWait)
	defer timer.Stop()
	select {
	case bulkhead.places <- struct{}{}:
		return bulkhead.leave, nil
	case <-timer.C:
		return nil, ErrBulkheadFull
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (bulkhead *Bulkhead) leave() { <-bulkhead.places }
