package main

import (
	"context"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

// crowd holds what all guests share and everything that is measured.
type crowd struct {
	address string
	client  *http.Client

	inside      atomic.Int64
	refusals    atomic.Int64
	lost        atomic.Int64
	messages    atomic.Int64
	isLeaving   atomic.Bool
	toastedAt   atomic.Int64
	toastNumber atomic.Int64

	mutex      sync.Mutex
	sockets    []*websocket.Conn
	reasons    map[string]int
	heardToast []int64
	gestures   []int64
	chats      []int64
	cues       []int64
	revision   []int64 // the newest one each guest has seen
	revisions  map[int64][]int64
}

func newCrowd(address string, size int) *crowd {
	return &crowd{
		address: address, client: &http.Client{Transport: &http.Transport{}},
		sockets: make([]*websocket.Conn, size), reasons: map[string]int{}, heardToast: make([]int64, size),
		revision: make([]int64, size), revisions: map[int64][]int64{},
	}
}

func (crowd *crowd) follow(number int, socket *websocket.Conn) {
	crowd.mutex.Lock()
	defer crowd.mutex.Unlock()
	crowd.sockets[number] = socket
}

func (crowd *crowd) arrived() { crowd.inside.Add(1) }

func (crowd *crowd) left(isUnexpected bool) {
	crowd.inside.Add(-1)
	if isUnexpected && !crowd.isLeaving.Load() {
		crowd.lost.Add(1)
	}
}

func (crowd *crowd) refused(err error) {
	crowd.refusals.Add(1)
	crowd.mutex.Lock()
	defer crowd.mutex.Unlock()
	if reason := err.Error(); len(crowd.reasons) < 10 || crowd.reasons[reason] > 0 {
		crowd.reasons[reason]++
	}
}

func (crowd *crowd) heard(number int, message serverMessage) {
	now := time.Now().UnixMilli()
	crowd.messages.Add(1)
	switch message.Type {
	case "room_pulse":
		if message.Data.Gestures[markedGesture].Burst <= 0 {
			return
		}
		toast, sentAt := crowd.toastNumber.Load(), crowd.toastedAt.Load()
		crowd.mutex.Lock()
		defer crowd.mutex.Unlock()
		if toast > 0 && crowd.heardToast[number] != toast {
			crowd.heardToast[number] = toast
			crowd.gestures = append(crowd.gestures, now-sentAt)
		}
	case "chat_message":
		if sentAt, err := strconv.ParseInt(strings.TrimPrefix(message.Data.Text, markedChatPrefix), 10, 64); err == nil {
			crowd.mutex.Lock()
			defer crowd.mutex.Unlock()
			crowd.chats = append(crowd.chats, now-sentAt)
		}
	case "stage_cue":
		crowd.mutex.Lock()
		defer crowd.mutex.Unlock()
		previous, revision := crowd.revision[number], message.Data.Order[0]
		crowd.revision[number] = revision
		if previous > 0 && revision > previous {
			crowd.revisions[revision] = append(crowd.revisions[revision], now)
			return
		}
		crowd.cues = append(crowd.cues, now-message.Data.Current.StartsAt)
	}
}

// toast is the one gesture nobody else makes, so its journey can be timed.
func (crowd *crowd) toast(ctx context.Context, host *guest) error {
	crowd.mutex.Lock()
	socket := crowd.sockets[host.number]
	crowd.mutex.Unlock()
	crowd.toastedAt.Store(time.Now().UnixMilli())
	crowd.toastNumber.Add(1)
	return host.say(ctx, socket, "gesture", map[string]any{"key": markedGesture})
}

// dropEverybody cuts every connection without a goodbye, like a network failure.
func (crowd *crowd) dropEverybody() {
	crowd.isLeaving.Store(true)
	crowd.mutex.Lock()
	sockets := slices.Clone(crowd.sockets)
	crowd.mutex.Unlock()
	var waitGroup sync.WaitGroup
	for _, socket := range sockets {
		if socket != nil {
			waitGroup.Go(func() { _ = socket.CloseNow() })
		}
	}
	waitGroup.Wait()
}

type spread struct {
	Count int   `json:"count"`
	P50   int64 `json:"p50"`
	P95   int64 `json:"p95"`
	P99   int64 `json:"p99"`
	Max   int64 `json:"max"`
}

func spreadOf(values []int64) spread {
	if len(values) == 0 {
		return spread{}
	}
	sorted := slices.Sorted(slices.Values(values))
	at := func(share float64) int64 { return sorted[int(math.Ceil(share*float64(len(sorted))))-1] }
	return spread{Count: len(sorted), P50: at(0.5), P95: at(0.95), P99: at(0.99), Max: sorted[len(sorted)-1]}
}
