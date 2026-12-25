package application

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

// round is what a courier carries, and what became of it.
type round struct {
	mutex     sync.Mutex
	pushes    []Push
	problems  map[string]error
	finished  []string
	forgotten []string
	postponed map[string]time.Time
	atOnce    int
	busiest   int
}

func (round *round) Take(context.Context, time.Time, time.Time, int) ([]Push, error) {
	return round.pushes, nil
}
func (round *round) Postpone(_ context.Context, push Push, until time.Time) error {
	round.mutex.Lock()
	defer round.mutex.Unlock()
	round.postponed[push.NoticeID] = until
	return nil
}
func (round *round) Finish(_ context.Context, push Push) error {
	round.mutex.Lock()
	defer round.mutex.Unlock()
	round.finished = append(round.finished, push.NoticeID)
	return nil
}
func (round *round) Forget(_ context.Context, deviceID string) error {
	round.mutex.Lock()
	defer round.mutex.Unlock()
	round.forgotten = append(round.forgotten, deviceID)
	return nil
}
func (round *round) PublicKey() string                          { return "key" }
func (round *round) Accepts(notice.Device) error                { return nil }
func (round *round) Greet(context.Context, notice.Device) error { return round.problems["greeting"] }
func (round *round) Send(_ context.Context, push Push) error {
	round.count(1)
	defer round.count(-1)
	time.Sleep(time.Millisecond)
	return round.problems[push.NoticeID]
}
func (round *round) count(change int) {
	round.mutex.Lock()
	defer round.mutex.Unlock()
	round.atOnce += change
	round.busiest = max(round.busiest, round.atOnce)
}

func TestOneDeadPushServiceDoesNotHoldUpTheOthers(t *testing.T) {
	store := newMemory()
	store.now = startsAt
	carried := &round{
		postponed: map[string]time.Time{},
		problems: map[string]error{
			"down": errors.New("connection refused"), "refused": ErrPushRefused, "gone": notice.ErrNoDevice,
		},
	}
	for _, noticeID := range []string{"down", "a", "refused", "gone", "b"} {
		carried.pushes = append(carried.pushes, Push{NoticeID: noticeID, Attempts: 2, Device: notice.Device{ID: "device of " + noticeID}})
	}
	for range pushBatch {
		carried.pushes = append(carried.pushes, Push{NoticeID: "many"})
	}
	if _, err := (Courier{Pushes: carried, Pusher: carried, Clock: store, Logger: quiet}).Deliver(t.Context()); err != nil {
		t.Fatal(err)
	}
	finished := slices.DeleteFunc(carried.finished, func(noticeID string) bool { return noticeID == "many" })
	slices.Sort(finished)
	if !slices.Equal(finished, []string{"a", "b", "refused"}) || !slices.Equal(carried.forgotten, []string{"device of gone"}) {
		t.Errorf("finished %v, forgotten %v", finished, carried.forgotten)
	}
	if len(carried.postponed) != 1 || !carried.postponed["down"].Equal(startsAt.Add(2*time.Minute)) {
		t.Errorf("postponed %v", carried.postponed)
	}
	if carried.busiest < 2 || carried.busiest > pushesAtOnce {
		t.Errorf("%d at once", carried.busiest)
	}
}

type memoryDevices struct {
	UnitOfWork
	kept []string
}

func (devices *memoryDevices) Direct() Stores { return Stores{Devices: devices} }
func (devices *memoryDevices) Put(_ context.Context, device notice.Device, _ time.Time, _ int) (bool, error) {
	if slices.Contains(devices.kept, device.Endpoint) {
		return false, nil
	}
	devices.kept = append(devices.kept, device.Endpoint)
	return true, nil
}
func (devices *memoryDevices) Remove(_ context.Context, _, endpoint string) error {
	devices.kept = slices.DeleteFunc(devices.kept, func(kept string) bool { return kept == endpoint })
	return nil
}

func TestADeviceThatCannotBeGreetedIsNotKept(t *testing.T) {
	store, kept := newMemory(), &memoryDevices{}
	service := &round{problems: map[string]error{"greeting": notice.ErrNoDevice}}
	devices := Devices{Work: kept, Pusher: service, Limiter: alwaysAllow{}, Clock: store}
	device := notice.Device{Endpoint: "https://push.example.org/abc", TimeZone: "Europe/Paris"}
	if err := devices.Put(t.Context(), guest.Guest{ID: "an"}, device); !errors.Is(err, ErrPushUnavailable) || len(kept.kept) != 0 {
		t.Fatalf("%v, kept %v", err, kept.kept)
	}
	service.problems = nil
	if err := devices.Put(t.Context(), guest.Guest{ID: "an"}, device); err != nil || len(kept.kept) != 1 {
		t.Fatalf("%v, kept %v", err, kept.kept)
	}
	// Known already, so it is not greeted again, whatever the service would say.
	service.problems = map[string]error{"greeting": notice.ErrNoDevice}
	if err := devices.Put(t.Context(), guest.Guest{ID: "an"}, device); err != nil {
		t.Error(err)
	}
	if err := (Devices{}).Put(t.Context(), guest.Guest{ID: "an"}, device); !errors.Is(err, ErrPushUnavailable) {
		t.Errorf("without a key: %v", err)
	}
}
