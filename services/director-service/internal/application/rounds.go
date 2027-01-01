package application

import (
	"context"
	"time"
)

// inRounds acts at once and again after every period, until the context ends. A
// round that takes longer than the period is followed by the next one right away.
func inRounds(ctx context.Context, period time.Duration, act func()) error {
	ticker := time.NewTicker(period)
	defer ticker.Stop()
	for {
		act()
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
	}
}

// inBatches takes batch after batch in every round, and rests when none is waiting.
func inBatches(ctx context.Context, period time.Duration, take func() (isMore bool)) error {
	return inRounds(ctx, period, func() {
		for ctx.Err() == nil && take() {
		}
	})
}
