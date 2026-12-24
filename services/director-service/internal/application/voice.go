package application

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

const voiceReconcileEvery = 15 * time.Second

var limitVoiceAccess = RateLimit{Action: "voice", Count: 20, Per: time.Minute}

type Voice struct {
	Work        UnitOfWork
	Door        Door
	Server      VoiceServer
	Eligibility guest.ChatEligibility
	Limiter     RateLimiter
	Clock       Clock
	Logger      *slog.Logger
}

func (voice Voice) IssueAccess(ctx context.Context, visitor guest.Guest, tableID string) (VoiceAccess, error) {
	if !voice.Eligibility.MayTalk(visitor) {
		return VoiceAccess{}, ErrMayNotTalk
	}
	if !voice.Limiter.Allow(ctx, limitVoiceAccess, visitor.ID) {
		return VoiceAccess{}, ErrRateLimited
	}
	stores := voice.Work.Direct()
	table, err := stores.Tables.Find(ctx, tableID)
	if err != nil {
		return VoiceAccess{}, err
	}
	if table.ChairOf(visitor.ID) == 0 {
		return VoiceAccess{}, ErrNotSeated
	}
	if err := voice.Door.Check(ctx, table.ShowID, visitor.ID); err != nil {
		return VoiceAccess{}, err
	}
	now := voice.Clock.Now()
	state, err := stores.Moderation.Load(ctx, visitor.ID)
	if err != nil {
		return VoiceAccess{}, err
	}
	if state.IsMuted(now) {
		return VoiceAccess{}, ErrMayNotTalk
	}
	return voice.Server.IssueAccess(tableID, visitor, now)
}

// Run repeatedly compares who is in a voice room with who is at the table. This
// is what guarantees that nobody keeps listening to a table they left, however
// many earlier calls to the voice server failed.
func (voice Voice) Run(ctx context.Context) error {
	ticker := time.NewTicker(voiceReconcileEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
			if err := voice.Reconcile(ctx); err != nil && ctx.Err() == nil {
				voice.Logger.Warn("voice rooms could not be checked", "error", err)
			}
		}
	}
}

func (voice Voice) Reconcile(ctx context.Context) error {
	rooms, err := voice.Server.ListRooms(ctx)
	if err != nil {
		return err
	}
	var problems []error
	for _, room := range rooms {
		if err := voice.reconcileRoom(ctx, room); err != nil {
			problems = append(problems, err)
		}
	}
	return errors.Join(problems...)
}

func (voice Voice) reconcileRoom(ctx context.Context, room VoiceRoom) error {
	stores := voice.Work.Direct()
	table, err := stores.Tables.Find(ctx, room.TableID)
	if err != nil && !errors.Is(err, ErrTableNotFound) {
		return err
	}
	var problems []error
	staying := slices.DeleteFunc(slices.Clone(room.GuestIDs), func(guestID string) bool {
		isAllowed := table.ChairOf(guestID) > 0
		if isAllowed {
			state, err := stores.Moderation.Load(ctx, guestID)
			if err != nil {
				problems = append(problems, err)
			}
			isAllowed = err != nil || !state.IsMuted(voice.Clock.Now())
		}
		if !isAllowed {
			problems = append(problems, voice.Server.Remove(ctx, room.TableID, guestID))
		}
		return !isAllowed
	})
	pairs, err := stores.Moderation.BlockedPairs(ctx, staying)
	problems = append(problems, err)
	for _, pair := range pairs {
		problems = append(problems, voice.Server.Separate(ctx, room.TableID, pair))
	}
	return errors.Join(problems...)
}
