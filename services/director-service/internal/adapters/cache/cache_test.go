package cache

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestACrowdCausesOneLoad(t *testing.T) {
	var loads atomic.Int32
	release := make(chan struct{})
	loader := NewLoader(func(ctx context.Context, key string) (string, error) {
		loads.Add(1)
		<-release
		return "value of " + key, ctx.Err()
	})
	impatient, leave := context.WithCancel(t.Context())
	firstLeft := make(chan error)
	go func() { _, err := loader.Get(impatient, "a"); firstLeft <- err }()
	for loads.Load() == 0 {
		time.Sleep(time.Millisecond)
	}
	var waitGroup sync.WaitGroup
	for range 100 {
		waitGroup.Go(func() {
			if value, err := loader.Get(t.Context(), "a"); err != nil || value != "value of a" {
				t.Errorf("%q, %v", value, err)
			}
		})
	}
	leave()
	if err := <-firstLeft; !errors.Is(err, context.Canceled) {
		t.Error(err)
	}
	close(release)
	waitGroup.Wait()
	if loads.Load() != 1 {
		t.Errorf("%d loads", loads.Load())
	}
}

func TestFailuresAreNotKept(t *testing.T) {
	failures := 1
	loader := NewLoader(func(context.Context, string) (int, error) {
		if failures > 0 {
			failures--
			return 0, errors.New("away")
		}
		return 7, nil
	})
	if _, err := loader.Get(t.Context(), "a"); err == nil {
		t.Error("the failure was hidden")
	}
	if value, err := loader.Get(t.Context(), "a"); err != nil || value != 7 {
		t.Errorf("%d, %v", value, err)
	}
}

func TestAnOldValueIsLoadedOnceMoreForEverybody(t *testing.T) {
	var loads atomic.Int32
	loader := NewLoader(func(context.Context, string) (int32, error) { return loads.Add(1), nil })
	if _, err := loader.Get(t.Context(), "a"); err != nil {
		t.Fatal(err)
	}
	isNew := func(value int32) bool { return value >= 2 }
	var waitGroup sync.WaitGroup
	for range 100 {
		waitGroup.Go(func() {
			if value, err := loader.GetWhen(t.Context(), "a", isNew); err != nil || value != 2 {
				t.Errorf("%d, %v", value, err)
			}
		})
	}
	waitGroup.Wait()
	// Asking for what does not exist yet gets the newest there is.
	if value, err := loader.GetWhen(t.Context(), "a", func(int32) bool { return false }); err != nil || value != 3 {
		t.Errorf("%d, %v", value, err)
	}
}
