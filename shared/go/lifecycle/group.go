// Package lifecycle runs the long-lived parts of a process together: when one
// fails or the process is asked to stop, all of them stop.
package lifecycle

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"
)

type Task struct {
	Name string
	Run  func(ctx context.Context) error
}

var ErrShutdownTimeout = errors.New("some tasks did not stop in time")

// Run blocks until every task has returned. A task ending on its own, with or
// without an error, stops the others: a process missing one of its parts must
// be restarted rather than left half alive.
func Run(ctx context.Context, logger *slog.Logger, shutdownTimeout time.Duration, tasks ...Task) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	var (
		waitGroup sync.WaitGroup
		mutex     sync.Mutex
		failures  []error
	)
	for _, task := range tasks {
		waitGroup.Go(func() {
			defer cancel()
			err := task.Run(ctx)
			if ctx.Err() == nil {
				logger.Error("task ended unexpectedly", "task", task.Name, "error", err)
			}
			if err != nil && !errors.Is(err, context.Canceled) {
				mutex.Lock()
				defer mutex.Unlock()
				failures = append(failures, fmt.Errorf("%s: %w", task.Name, err))
			}
		})
	}
	finished := make(chan struct{})
	go func() { waitGroup.Wait(); close(finished) }()
	<-ctx.Done()
	select {
	case <-finished:
	case <-time.After(shutdownTimeout):
		return ErrShutdownTimeout
	}
	return errors.Join(failures...)
}
