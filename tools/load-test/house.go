package main

import (
	"context"
	"sync"
	"time"
)

// house is all rooms together, one crowd in each.
type house []*crowd

func (house house) sum(value func(*crowd) int64) (sum int64) {
	for _, crowd := range house {
		sum += value(crowd)
	}
	return sum
}

func (house house) inside() int64 {
	return house.sum(func(crowd *crowd) int64 { return crowd.inside.Load() })
}

func (house house) refusals() int64 {
	return house.sum(func(crowd *crowd) int64 { return crowd.refusals.Load() })
}

func (house house) messages() int64 {
	return house.sum(func(crowd *crowd) int64 { return crowd.messages.Load() })
}

func (house house) reasons() map[string]int {
	reasons := map[string]int{}
	for _, crowd := range house {
		crowd.mutex.Lock()
		for reason, count := range crowd.reasons {
			reasons[reason] += count
		}
		crowd.mutex.Unlock()
	}
	return reasons
}

func (house house) dropEverybody() {
	var waitGroup sync.WaitGroup
	for _, crowd := range house {
		waitGroup.Go(crowd.dropEverybody)
	}
	waitGroup.Wait()
}

func (house house) waitUntilFull(ctx context.Context, since time.Time, size int) (took time.Duration, isFull bool) {
	for ctx.Err() == nil && time.Since(since) < arrivalPatience {
		if house.inside() >= int64(size) {
			return time.Since(since), true
		}
		time.Sleep(lookEvery)
	}
	return time.Since(since), false
}

func (crowd *crowd) findings(showID string) map[string]any {
	crowd.mutex.Lock()
	defer crowd.mutex.Unlock()
	return map[string]any{
		"showId": showID, "guests": crowd.inside.Load(), "lost": crowd.lost.Load(), "strays": crowd.strays.Load(),
		"entrance": spreadOf(crowd.entrances), "gesture": spreadOf(crowd.gestures), "chat": spreadOf(crowd.chats),
		"cueLateness": spreadOf(crowd.cues), "revisions": receivedAt(crowd.revisions),
	}
}
