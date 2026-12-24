package redis

import (
	"context"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

var identifiers = system.Identifiers{}

func address(t *testing.T) string {
	t.Helper()
	address := os.Getenv("TEST_REDIS_URL") // redis://localhost:26379
	if address == "" {
		t.Skip("TEST_REDIS_URL is not set")
	}
	return address
}

func TestACrowdIsSpreadOverAreas(t *testing.T) {
	connection, err := Connect(address(t))
	if err != nil {
		t.Fatal(err)
	}
	defer connection.Close()
	// This is about the spread, not about how fast the machine is: a call that has
	// to wait too long for a connection uses the answer without Redis.
	if err := connection.Ping(t.Context()).Err(); err != nil {
		t.Fatal(err)
	}
	connections := make(chan struct{}, poolSize)
	areas, showID := Areas{Client: connection, Clock: system.Clock{}}, identifiers.NewID()
	counts, first := map[string]int{}, map[string]string{}
	var mutex sync.Mutex
	var waitGroup sync.WaitGroup
	for index := range 450 {
		waitGroup.Go(func() {
			connections <- struct{}{}
			defer func() { <-connections }()
			guestID := fmt.Sprint(index)
			area := areas.Assign(context.Background(), showID, guestID)
			mutex.Lock()
			defer mutex.Unlock()
			counts[area]++
			first[guestID] = area
		})
	}
	waitGroup.Wait()
	if len(counts) != 3 || counts["area-1"] != AreaCapacity || counts["area-2"] != AreaCapacity {
		t.Errorf("spread %v", counts)
	}
	if again := areas.Assign(context.Background(), showID, "7"); again != first["7"] {
		t.Errorf("a returning guest moved from %s to %s", first["7"], again)
	}
}

func TestRateLimiter(t *testing.T) {
	limit := application.RateLimit{Action: "test", Count: 2, Per: time.Second}
	away, err := Connect("redis://127.0.0.1:1")
	if err != nil {
		t.Fatal(err)
	}
	limiters := map[string]*RateLimiter{"without Redis": NewRateLimiter(away)}
	if os.Getenv("TEST_REDIS_URL") != "" {
		connection, err := Connect(address(t))
		if err != nil {
			t.Fatal(err)
		}
		limiters["with Redis"] = NewRateLimiter(connection)
	}
	for name, limiter := range limiters {
		t.Run(name, func(t *testing.T) {
			subject := identifiers.NewID()
			for attempt, expected := range []bool{true, true, false} {
				if limiter.Allow(t.Context(), limit, subject) != expected {
					t.Errorf("attempt %d", attempt+1)
				}
			}
			time.Sleep(limit.Per + 50*time.Millisecond)
			if !limiter.Allow(t.Context(), limit, subject) {
				t.Error("the limit must end")
			}
		})
	}
	if area := (Areas{Client: away, Clock: system.Clock{}}).Assign(t.Context(), "show", "guest"); area == "" {
		t.Error("a guest needs an area even without Redis")
	}
}
