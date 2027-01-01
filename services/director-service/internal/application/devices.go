package application

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

var limitDevices = RateLimit{Action: "push-device", Count: 20, Per: 10 * time.Minute}

// Devices keeps the browsers of guests who want notices there.
type Devices struct {
	Work    UnitOfWork
	Pusher  Pusher // nil where the house has no key for push services
	Limiter RateLimiter
	Clock   Clock
}

// PublicKey is empty where nothing is pushed.
func (devices Devices) PublicKey() string {
	if devices.Pusher == nil {
		return ""
	}
	return devices.Pusher.PublicKey()
}

// Put greets a new device at once: the guest sees that it works, and an
// endpoint that does not work is not kept.
func (devices Devices) Put(ctx context.Context, visitor guest.Guest, device notice.Device) error {
	if devices.Pusher == nil {
		return ErrPushUnavailable
	}
	device.GuestID = visitor.ID
	if err := errors.Join(device.Check(), devices.Pusher.Accepts(device)); err != nil {
		return err
	}
	if !devices.Limiter.Allow(ctx, limitDevices, visitor.ID) {
		return ErrRateLimited
	}
	store := devices.Work.Direct().Devices
	isNew, err := store.Put(ctx, device, devices.Clock.Now(), notice.DevicesPerGuest)
	if err != nil || !isNew {
		return err
	}
	if err := devices.Pusher.Greet(ctx, device); err != nil {
		return errors.Join(ErrPushUnavailable, err, store.Remove(ctx, visitor.ID, device.Endpoint))
	}
	return nil
}

func (devices Devices) Remove(ctx context.Context, visitor guest.Guest, endpoint string) error {
	return devices.Work.Direct().Devices.Remove(ctx, visitor.ID, endpoint)
}

const (
	pushBatch = 100
	// pushesAtOnce keeps one slow push service from holding up all others.
	pushesAtOnce   = 10
	pushLimit      = 10 * time.Second
	pushesPromised = pushBatch/pushesAtOnce*pushLimit + time.Minute
)

// Courier carries notices to devices. Each device has its own push service, so
// unlike for letters one that fails says nothing about the next.
type Courier struct {
	Pushes PushStore
	Pusher Pusher
	Clock  Clock
	Logger *slog.Logger
}

func (courier Courier) Run(ctx context.Context) error {
	return inBatches(ctx, postEvery, func() (isMore bool) {
		isMore, err := courier.Deliver(ctx)
		if err != nil && ctx.Err() == nil {
			courier.Logger.Warn("the queue of pushes cannot be read or written", "error", err)
		}
		return isMore
	})
}

// Deliver carries one batch and reports whether there may be another one.
func (courier Courier) Deliver(ctx context.Context) (isMore bool, err error) {
	now := courier.Clock.Now()
	pushes, err := courier.Pushes.Take(ctx, now, now.Add(pushesPromised), pushBatch)
	if err != nil {
		return false, err
	}
	var group sync.WaitGroup
	hands, problems := make(chan struct{}, pushesAtOnce), make([]error, len(pushes))
	for index, push := range pushes {
		hands <- struct{}{}
		group.Go(func() {
			defer func() { <-hands }()
			problems[index] = courier.carry(ctx, push)
		})
	}
	group.Wait()
	err = errors.Join(problems...)
	return err == nil && len(pushes) == pushBatch, err
}

// carry only returns problems with the queue itself.
func (courier Courier) carry(ctx context.Context, push Push) error {
	sending, cancel := context.WithTimeout(ctx, pushLimit)
	defer cancel()
	err := courier.Pusher.Send(sending, push)
	switch {
	case err == nil:
		return courier.Pushes.Finish(ctx, push)
	case errors.Is(err, notice.ErrNoDevice):
		return courier.Pushes.Forget(ctx, push.Device.ID)
	case errors.Is(err, ErrPushRefused):
		courier.Logger.Warn("a push was refused", "noticeId", push.NoticeID, "error", err)
		return courier.Pushes.Finish(ctx, push)
	default:
		courier.Logger.Warn("a push waits for another attempt", "noticeId", push.NoticeID, "attempts", push.Attempts, "error", err)
		return courier.Pushes.Postpone(ctx, push, courier.Clock.Now().Add(notice.RetryAfter(push.Attempts)))
	}
}
