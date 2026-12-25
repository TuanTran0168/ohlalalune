package postgres

import (
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func putDevice(t *testing.T, visitor guest.Guest, endpoint string, now time.Time) (isNew bool) {
	t.Helper()
	device := notice.Device{GuestID: visitor.ID, Endpoint: endpoint, PublicKey: "key", Secret: "secret", TimeZone: "Europe/Paris"}
	isNew, err := deviceStore{pool}.Put(t.Context(), device, now, notice.DevicesPerGuest)
	if err != nil {
		t.Fatal(err)
	}
	return isNew
}

func TestEveryDeviceHearsOnceUntilItIsGone(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	visitor, now := newGuest(t, "an"), timeline.StartsAt.Add(-time.Hour)
	prefix := "https://push.example.org/" + visitor.ID
	for _, device := range []string{"/phone", "/laptop"} {
		if !putDevice(t, visitor, prefix+device, now) {
			t.Fatal("it was not new")
		}
	}
	if putDevice(t, visitor, prefix+"/phone", now) {
		t.Error("a device that comes back is not new")
	}
	ask(t, visitor, timeline.ShowID, notice.WishReminder, timeline.StartsAt.Add(-24*time.Hour))
	for range 2 {
		if err := herald(now).Announce(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	// Who turns pushes on later is not told what is past.
	putDevice(t, visitor, prefix+"/tablet", now)

	pushes := Pushes{pool}
	take := func(now time.Time) (taken []application.Push) {
		t.Helper()
		taken, err := pushes.Take(t.Context(), now, now.Add(time.Minute), 1000)
		if err != nil {
			t.Fatal(err)
		}
		taken = slices.DeleteFunc(taken, func(push application.Push) bool { return push.Device.GuestID != visitor.ID })
		slices.SortFunc(taken, func(one, other application.Push) int { return len(one.Device.Endpoint) - len(other.Device.Endpoint) })
		return taken
	}
	taken := take(now)
	if len(taken) != 2 || taken[0].Device.Endpoint != prefix+"/phone" || taken[0].Kind != notice.EveningReminder ||
		taken[0].Attempts != 1 || taken[0].Device.TimeZone != "Europe/Paris" || !taken[0].UsefulUntil.Equal(timeline.StartsAt) {
		t.Fatalf("%+v", taken)
	}
	if again := take(now); len(again) != 0 {
		t.Error("a push that is on its way was taken twice")
	}
	if err := pushes.Finish(t.Context(), taken[0]); err != nil {
		t.Fatal(err)
	}
	if left := take(now.Add(2 * time.Minute)); len(left) != 1 || left[0].Device.Endpoint != prefix+"/laptop" || left[0].Attempts != 2 {
		t.Fatalf("%+v", left)
	}
	if err := pushes.Forget(t.Context(), taken[1].Device.ID); err != nil {
		t.Fatal(err)
	}
	if left := take(now.Add(10 * time.Minute)); len(left) != 0 {
		t.Errorf("a device that is gone still gets %+v", left)
	}
}

func TestAPushThatComesTooLateIsDropped(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	visitor, now := newGuest(t, "an"), timeline.StartsAt.Add(-time.Hour)
	putDevice(t, visitor, "https://push.example.org/late/"+visitor.ID, now)
	ask(t, visitor, timeline.ShowID, notice.WishReminder, timeline.StartsAt.Add(-24*time.Hour))
	if err := herald(now).Announce(t.Context()); err != nil {
		t.Fatal(err)
	}
	taken, err := Pushes{pool}.Take(t.Context(), timeline.StartsAt, timeline.StartsAt.Add(time.Minute), 1000)
	if err != nil {
		t.Fatal(err)
	}
	if slices.ContainsFunc(taken, func(push application.Push) bool { return push.Device.GuestID == visitor.ID }) {
		t.Error("the evening has begun and the reminder still goes out")
	}
}

func TestAGuestKeepsTheNewestDevices(t *testing.T) {
	visitor, now := newGuest(t, "many"), time.Now()
	for number := range notice.DevicesPerGuest + 2 {
		putDevice(t, visitor, fmt.Sprintf("https://push.example.org/%s/%d", visitor.ID, number), now.Add(time.Duration(number)*time.Second))
	}
	var count int
	var hasFirst bool
	if err := pool.QueryRow(t.Context(), `SELECT count(*), bool_or(endpoint LIKE '%/0') FROM devices WHERE guest_id = $1`, visitor.ID).Scan(&count, &hasFirst); err != nil {
		t.Fatal(err)
	}
	if count != notice.DevicesPerGuest || hasFirst {
		t.Errorf("%d devices, the oldest among them: %v", count, hasFirst)
	}
}
