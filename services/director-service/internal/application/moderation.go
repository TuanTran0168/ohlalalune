package application

import (
	"context"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/moderation"
)

var (
	limitReports = RateLimit{Action: "report", Count: 10, Per: 10 * time.Minute}
	limitBlocks  = RateLimit{Action: "block", Count: 30, Per: time.Minute}
)

const (
	muteReasonReports  = "reported by several guests"
	muteReasonOperator = "muted by an operator"
	muteReasonNone     = ""
)

type Moderation struct {
	Work    UnitOfWork
	Archive ChatArchive
	Limiter RateLimiter
	Clock   Clock
}

func (useCase Moderation) SetBlocked(ctx context.Context, guestID, otherID string, isBlocked bool) error {
	if guestID == otherID {
		return moderation.ErrOwnMessage
	}
	if !useCase.Limiter.Allow(ctx, limitBlocks, guestID) {
		return ErrRateLimited
	}
	return useCase.change(ctx, guestID, func(ctx context.Context, stores Stores, state *moderation.State) (string, error) {
		isAlready := slices.Contains(state.BlockedGuestIDs, otherID)
		if isAlready == isBlocked {
			return muteReasonNone, errNothingChanged
		}
		if isBlocked && len(state.BlockedGuestIDs) >= moderation.MaximumBlocks {
			return muteReasonNone, moderation.ErrTooManyBlocks
		}
		if err := stores.Moderation.SetBlocked(ctx, guestID, otherID, isBlocked); err != nil {
			return muteReasonNone, err
		}
		state.BlockedGuestIDs = slices.DeleteFunc(state.BlockedGuestIDs, func(id string) bool { return id == otherID })
		if isBlocked {
			state.BlockedGuestIDs = append(state.BlockedGuestIDs, otherID)
		}
		return muteReasonNone, nil
	})
}

// Report keeps the server's own copy of the message: the text a reporter claims
// to have seen is never trusted.
func (useCase Moderation) Report(ctx context.Context, reporterID, messageID, reason string) error {
	if err := moderation.CheckReason(reason); err != nil {
		return err
	}
	if !useCase.Limiter.Allow(ctx, limitReports, reporterID) {
		return ErrRateLimited
	}
	message, err := useCase.Archive.Find(ctx, messageID)
	if err != nil {
		return err
	}
	if message.AuthorID == reporterID {
		return moderation.ErrOwnMessage
	}
	now := useCase.Clock.Now()
	return useCase.change(ctx, message.AuthorID, func(ctx context.Context, stores Stores, state *moderation.State) (string, error) {
		if err := stores.Moderation.InsertReport(ctx, Report{ReporterID: reporterID, Reason: reason, Message: message}, now); err != nil {
			return muteReasonNone, err
		}
		reporters, err := stores.Moderation.CountRecentReporters(ctx, message.AuthorID, now.Add(-moderation.ReportWindow))
		if err != nil {
			return muteReasonNone, err
		}
		muted, isChanged := state.MuteAfterReport(reporters, now)
		if !isChanged {
			return muteReasonNone, errNothingChanged
		}
		*state = muted
		return muteReasonReports, nil
	})
}

func (useCase Moderation) Mute(ctx context.Context, guestID string, duration time.Duration) error {
	if err := moderation.CheckMute(duration); err != nil {
		return err
	}
	return useCase.change(ctx, guestID, func(_ context.Context, _ Stores, state *moderation.State) (string, error) {
		state.MutedUntil = useCase.Clock.Now().Add(duration)
		return muteReasonOperator, nil
	})
}

type nothingChanged struct{}

func (nothingChanged) Error() string { return "nothing changed" }

// errNothingChanged keeps what a change already stored but announces nothing.
var errNothingChanged = nothingChanged{}

func (useCase Moderation) change(ctx context.Context, guestID string, apply func(context.Context, Stores, *moderation.State) (reason string, err error)) error {
	return useCase.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Guests.Lock(ctx, guestID); err != nil {
			return err
		}
		state, err := stores.Moderation.Load(ctx, guestID)
		if err != nil {
			return err
		}
		reason, err := apply(ctx, stores, &state)
		if err == errNothingChanged {
			return nil
		}
		if err != nil {
			return err
		}
		saved, err := stores.Moderation.Save(ctx, state, reason)
		if err != nil {
			return err
		}
		return stores.Announcer.ModerationChanged(ctx, saved)
	})
}
