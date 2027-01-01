package application

import (
	"context"
	"testing"
	"testing/synctest"
	"time"
)

func TestWorkInRounds(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, stop := context.WithTimeout(t.Context(), 25*time.Second)
		defer stop()
		waiting, batches := 3, 0
		err := inBatches(ctx, 10*time.Second, func() bool {
			batches++
			waiting = max(waiting-1, 0)
			return waiting > 0
		})
		// Three at once, and then one look in each of the two rounds that follow.
		if err != nil || batches != 5 {
			t.Errorf("%d batches, %v", batches, err)
		}
	})
}
