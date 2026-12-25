package application

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

var limitWishes = RateLimit{Action: "show-wish", Count: 30, Per: time.Minute}

// Notices is what a guest was told, and what they asked to be told.
type Notices struct {
	Work    UnitOfWork
	Limiter RateLimiter
	Clock   Clock
}

func (notices Notices) List(ctx context.Context, visitor guest.Guest) ([]ListedNotice, error) {
	return notices.Work.Direct().Notices.ListFor(ctx, visitor.ID)
}

func (notices Notices) MarkSeen(ctx context.Context, visitor guest.Guest) error {
	return notices.Work.Direct().Notices.MarkSeen(ctx, visitor.ID, notices.Clock.Now())
}

func (notices Notices) Wishes(ctx context.Context, visitor guest.Guest) ([]ShowWish, error) {
	return notices.Work.Direct().Notices.ListWishes(ctx, visitor.ID, notices.Clock.Now())
}

func (notices Notices) Ask(ctx context.Context, visitor guest.Guest, wish ShowWish) error {
	if wish.Wish != notice.WishPlace && wish.Wish != notice.WishReminder {
		return notice.ErrUnknownWish
	}
	if !notices.Limiter.Allow(ctx, limitWishes, visitor.ID) {
		return ErrRateLimited
	}
	return notices.Work.Direct().Notices.PutWish(ctx, visitor.ID, wish, notices.Clock.Now())
}

func (notices Notices) TakeBack(ctx context.Context, visitor guest.Guest, showID string) error {
	return notices.Work.Direct().Notices.RemoveWish(ctx, visitor.ID, showID)
}

const actionSwitch = "notice_switched"

// SwitchState is a switch as it stands.
type SwitchState struct {
	notice.Switch
	IsOn bool
}

func (house House) NoticeSwitches(ctx context.Context) ([]SwitchState, error) {
	switches, err := house.Work.Direct().Notices.ReadSwitches(ctx)
	if err != nil {
		return nil, err
	}
	states := []SwitchState{}
	for _, kind := range notice.EveryKind {
		for _, channel := range notice.EveryChannel {
			wanted := notice.Switch{Kind: kind, Channel: channel}
			states = append(states, SwitchState{wanted, switches.IsOn(wanted)})
		}
	}
	return states, nil
}

func (house House) SwitchNotice(ctx context.Context, member staff.Member, changed notice.Switch, isOn bool) error {
	if !changed.IsKnown() {
		return ErrUnknownSwitch
	}
	now := house.Clock.Now()
	return house.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Notices.PutSwitch(ctx, changed, isOn, now); err != nil {
			return err
		}
		details := map[string]any{"channel": string(changed.Channel), "isOn": isOn}
		return stores.Staff.RecordAction(ctx, member.ID, StaffAction{Action: actionSwitch, Subject: string(changed.Kind), Details: details, CreatedAt: now})
	})
}

// tell writes news down for these guests, on the ways that are switched on.
func tell(ctx context.Context, stores Stores, news News, startsAt, now time.Time, guestIDs ...string) error {
	switches, err := stores.Notices.ReadSwitches(ctx)
	if err != nil {
		return err
	}
	news.Routes, news.UsefulUntil = switches.RoutesOf(news.Kind), notice.UsefulUntil(news.Kind, startsAt, now)
	if news.Routes.IsSilent() {
		return nil
	}
	return stores.Notices.Tell(ctx, news, guestIDs, now)
}

// tellOfTicket is part of the transaction that issues the ticket.
func tellOfTicket(ctx context.Context, stores Stores, before, after ticketing.Order) error {
	if after.Status != ticketing.StatusIssued || before.Status == ticketing.StatusIssued {
		return nil
	}
	return tell(ctx, stores, News{Kind: notice.TicketIssued, ShowID: after.ShowID, Reference: after.ID}, time.Time{}, after.ChangedAt, after.GuestID)
}

// tellOfCancellation is part of the transaction that takes a ticket back.
func tellOfCancellation(ctx context.Context, stores Stores, order ticketing.Order) error {
	return tell(ctx, stores, News{Kind: notice.EveningCancelled, ShowID: order.ShowID}, time.Time{}, order.ChangedAt, order.GuestID)
}

const (
	heraldEvery = 30 * time.Second
	heraldBatch = 500
	heraldLimit = time.Minute
)

// Herald finds out from what is stored who has to be told something. It
// remembers nothing itself, so it carries on after any crash, and several
// instances may run it at once: the same news is never written down twice.
type Herald struct {
	Work   UnitOfWork
	Clock  Clock
	Logger *slog.Logger
}

func (herald Herald) Run(ctx context.Context) error {
	ticker := time.NewTicker(heraldEvery)
	defer ticker.Stop()
	for {
		if err := herald.Announce(ctx); err != nil && ctx.Err() == nil {
			herald.Logger.Warn("some notices wait for the next round", "error", err)
		}
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
	}
}

func (herald Herald) Announce(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, heraldLimit)
	defer cancel()
	now, stores := herald.Clock.Now(), herald.Work.Direct()
	return errors.Join(
		herald.tellAll(ctx, notice.EveningReminder, func(ctx context.Context) ([]Reader, error) {
			return stores.Notices.ListUnreminded(ctx, now, now.Add(notice.RemindBefore), notice.RemindBefore, heraldBatch)
		}),
		herald.tellAll(ctx, notice.EveningCancelled, func(ctx context.Context) ([]Reader, error) {
			return stores.Notices.ListUntoldOfCancellation(ctx, heraldBatch)
		}),
		herald.tellAll(ctx, notice.FavouriteSong, func(ctx context.Context) ([]Reader, error) {
			return stores.Notices.ListUntoldOfFavourites(ctx, now, now.Add(notice.FavouritesAhead), now.Add(-notice.FavouritesPause), heraldBatch)
		}),
		herald.offerPlaces(ctx, now),
	)
}

// tellAll goes on batch by batch until nobody is left who was not told.
func (herald Herald) tellAll(ctx context.Context, kind notice.Kind, list func(context.Context) ([]Reader, error)) error {
	stores := herald.Work.Direct()
	switches, err := stores.Notices.ReadSwitches(ctx)
	if err != nil || switches.RoutesOf(kind).IsSilent() {
		return err // the list would never get shorter
	}
	for {
		readers, err := list(ctx)
		if err != nil {
			return err
		}
		type topic struct{ showID, subject string }
		guests, startsAt := map[topic][]string{}, map[string]time.Time{}
		for _, reader := range readers {
			about := topic{reader.ShowID, reader.Subject}
			guests[about] = append(guests[about], reader.GuestID)
			startsAt[reader.ShowID] = reader.StartsAt
		}
		for about, guestIDs := range guests {
			news := News{Kind: kind, ShowID: about.showID, Subject: about.subject}
			if err := tell(ctx, stores, news, startsAt[about.showID], herald.Clock.Now(), guestIDs...); err != nil {
				return err
			}
		}
		if len(readers) < heraldBatch {
			return nil
		}
	}
}

// offerPlaces tells the first in the queue, and the next ones only when the
// places are still free a while later.
func (herald Herald) offerPlaces(ctx context.Context, now time.Time) error {
	return herald.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if isOurs, err := stores.Notices.LockRound(ctx); err != nil || !isOurs {
			return err
		}
		shows, err := stores.Notices.ListFreePlaces(ctx, now, now.Add(-notice.PlaceAnswerTime))
		if err != nil {
			return err
		}
		for _, free := range shows {
			guestIDs, err := stores.Notices.TakeWaiting(ctx, free.ShowID, notice.TellAbout(free.Places), now)
			if err != nil {
				return err
			}
			// A guest may ask again after they were too late once.
			news := News{Kind: notice.PlaceFree, ShowID: free.ShowID, Reference: now.Format(time.RFC3339)}
			if err := tell(ctx, stores, news, free.StartsAt, now, guestIDs...); err != nil {
				return err
			}
		}
		return nil
	})
}
