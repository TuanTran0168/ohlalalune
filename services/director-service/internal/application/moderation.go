package application

import (
	"context"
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
)

type Moderation struct {
	Work    UnitOfWork
	Archive ChatArchive
	Limiter RateLimiter
	Clock   Clock
}

func (useCase Moderation) SetBlocked(ctx context.Context, guestID, otherID string, isBlocked bool) error {
	if !useCase.Limiter.Allow(ctx, limitBlocks, guestID) {
		return ErrRateLimited
	}
	return useCase.change(ctx, guestID, func(ctx context.Context, stores Stores, state moderation.State) (moderation.State, bool, error) {
		changed, isChanged, err := state.SetBlocked(otherID, isBlocked)
		if err != nil || !isChanged {
			return state, false, err
		}
		return changed, true, stores.Moderation.SetBlocked(ctx, guestID, otherID, isBlocked)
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
	return useCase.change(ctx, message.AuthorID, func(ctx context.Context, stores Stores, state moderation.State) (moderation.State, bool, error) {
		if err := stores.Moderation.InsertReport(ctx, Report{ReporterID: reporterID, Reason: reason, Message: message}, now); err != nil {
			return state, false, err
		}
		reporters, err := stores.Moderation.CountRecentReporters(ctx, message.AuthorID, now.Add(-moderation.ReportWindow))
		if err != nil {
			return state, false, err
		}
		muted, isChanged := state.MuteAfterReport(reporters, now)
		if !isChanged {
			return state, false, nil
		}
		return muted, true, stores.Moderation.SaveMute(ctx, message.AuthorID, muted.MutedUntil, muteReasonReports)
	})
}

func (useCase Moderation) Mute(ctx context.Context, guestID string, duration time.Duration) error {
	if err := moderation.CheckMute(duration); err != nil {
		return err
	}
	return useCase.change(ctx, guestID, func(ctx context.Context, stores Stores, state moderation.State) (moderation.State, bool, error) {
		state.MutedUntil = useCase.Clock.Now().Add(duration)
		return state, true, stores.Moderation.SaveMute(ctx, guestID, state.MutedUntil, muteReasonOperator)
	})
}

// change stores what apply did and announces the new state if there is one.
func (useCase Moderation) change(ctx context.Context, guestID string, apply func(context.Context, Stores, moderation.State) (changed moderation.State, isChanged bool, err error)) error {
	return useCase.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Guests.Lock(ctx, guestID); err != nil {
			return err
		}
		state, err := stores.Moderation.Load(ctx, guestID)
		if err != nil {
			return err
		}
		state, isChanged, err := apply(ctx, stores, state)
		if err != nil || !isChanged {
			return err
		}
		if state.Revision, err = stores.Moderation.RaiseRevision(ctx, guestID); err != nil {
			return err
		}
		return stores.Announcer.ModerationChanged(ctx, state)
	})
}
