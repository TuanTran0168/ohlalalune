// Package resilience holds the small policies that keep one failing dependency
// from becoming everybody's problem.
package resilience

import (
	"context"
	"math/rand/v2"
	"time"
)

// Backoff doubles its ceiling on every attempt and picks a random delay below
// it, so callers that failed together do not retry together.
type Backoff struct {
	First   time.Duration
	Longest time.Duration
}

func (backoff Backoff) Ceiling(attempt int) time.Duration {
	ceiling := backoff.First
	for ; attempt > 0 && ceiling < backoff.Longest; attempt-- {
		ceiling *= 2
	}
	return min(ceiling, backoff.Longest)
}

func (backoff Backoff) Delay(attempt int) time.Duration {
	return time.Duration(rand.Int64N(int64(backoff.Ceiling(attempt)) + 1))
}

// Wait returns false when the context ended before the delay did.
func (backoff Backoff) Wait(ctx context.Context, attempt int) bool {
	return Sleep(ctx, backoff.Delay(attempt))
}

func Sleep(ctx context.Context, delay time.Duration) bool {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}
