package lifecycle

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"
)

var quiet = slog.New(slog.NewTextHandler(io.Discard, nil))

func untilStopped(ctx context.Context) error { <-ctx.Done(); return ctx.Err() }

func TestOneFailureStopsEverything(t *testing.T) {
	broken := errors.New("broken")
	err := Run(context.Background(), quiet, time.Second,
		Task{"healthy", untilStopped},
		Task{"failing", func(context.Context) error { return broken }},
	)
	if !errors.Is(err, broken) {
		t.Fatalf("expected the failure to be reported, got %v", err)
	}
}

func TestAskedToStopIsNotAFailure(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := Run(ctx, quiet, time.Second, Task{"healthy", untilStopped}); err != nil {
		t.Fatal(err)
	}
}

func TestReportsTasksThatRefuseToStop(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	release := make(chan struct{})
	defer close(release)
	err := Run(ctx, quiet, 10*time.Millisecond, Task{"stuck", func(context.Context) error { <-release; return nil }})
	if !errors.Is(err, ErrShutdownTimeout) {
		t.Fatalf("got %v", err)
	}
}
