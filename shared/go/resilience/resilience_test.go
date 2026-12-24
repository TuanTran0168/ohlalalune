package resilience

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestBackoffGrowsToALimit(t *testing.T) {
	backoff := Backoff{First: 100 * time.Millisecond, Longest: 5 * time.Second}
	for attempt, expected := range map[int]time.Duration{0: 100 * time.Millisecond, 3: 800 * time.Millisecond, 60: 5 * time.Second} {
		if got := backoff.Ceiling(attempt); got != expected {
			t.Errorf("attempt %d: %v, expected %v", attempt, got, expected)
		}
		if delay := backoff.Delay(attempt); delay < 0 || delay > expected {
			t.Errorf("attempt %d: delay %v is outside its ceiling", attempt, delay)
		}
	}
}

func TestWaitStopsWithTheContext(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if Sleep(ctx, time.Hour) {
		t.Fatal("expected the wait to be interrupted")
	}
}

func TestBulkheadTurnsExtraWorkAwayAndRecovers(t *testing.T) {
	bulkhead := NewBulkhead(1, time.Millisecond)
	leave, err := bulkhead.Enter(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := bulkhead.Enter(context.Background()); !errors.Is(err, ErrBulkheadFull) {
		t.Fatalf("expected a full bulkhead, got %v", err)
	}
	leave()
	if _, err := bulkhead.Enter(context.Background()); err != nil {
		t.Fatalf("the place was not given back: %v", err)
	}
}
