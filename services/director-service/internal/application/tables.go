package application

import (
	"context"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
)

var (
	limitOpenTables  = RateLimit{Action: "open-table", Count: 5, Per: time.Minute}
	limitInvitations = RateLimit{Action: "invitation", Count: 120, Per: time.Minute}
	limitSeatChanges = RateLimit{Action: "seat", Count: 20, Per: time.Minute}
)

type Tables struct {
	Work        UnitOfWork
	Shows       ShowReader
	Areas       AreaAllocator
	Door        Door
	Identifiers IdentifierGenerator
	Limiter     RateLimiter
	Clock       Clock
}

// Open creates a table and seats the guest who opened it.
func (tables Tables) Open(ctx context.Context, host guest.Guest, showID, rawPosition string) (seating.Table, error) {
	position, err := seating.ParsePosition(rawPosition)
	if err != nil {
		return seating.Table{}, err
	}
	if !tables.Limiter.Allow(ctx, limitOpenTables, host.ID) {
		return seating.Table{}, ErrRateLimited
	}
	if err := tables.requireOpenShow(ctx, showID); err != nil {
		return seating.Table{}, err
	}
	if err := tables.Door.Check(ctx, showID, host.ID); err != nil {
		return seating.Table{}, err
	}
	areaID, err := areaOf(ctx, tables.Work.Direct(), tables.Areas, showID, host.ID)
	if err != nil {
		return seating.Table{}, err
	}
	var opened seating.Table
	err = tables.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		created, err := stores.Tables.Create(ctx, seating.Table{
			ID: tables.Identifiers.NewID(), ShowID: showID, Position: position, AreaID: areaID, InviteCode: tables.Identifiers.NewInviteCode(),
		})
		if err != nil {
			return err
		}
		opened, err = moveGuest(ctx, stores, created.ID, 0, host.ID)
		return err
	})
	return opened, err
}

// FindByInvitation needs no guest session: friends open the link before they
// have one. The code itself is the secret, too long to be guessed.
func (tables Tables) FindByInvitation(ctx context.Context, networkAddress, inviteCode string) (seating.Table, error) {
	if !tables.Limiter.Allow(ctx, limitInvitations, networkAddress) {
		return seating.Table{}, ErrRateLimited
	}
	return tables.Work.Direct().Tables.FindByInviteCode(ctx, inviteCode)
}

// TakeSeat needs the invite code, because knowing a table's identifier is not
// an invitation. A guest already at the table may change chairs without it.
func (tables Tables) TakeSeat(ctx context.Context, visitor guest.Guest, tableID, inviteCode string, chairNumber int) (seating.Table, error) {
	if !tables.Limiter.Allow(ctx, limitSeatChanges, visitor.ID) {
		return seating.Table{}, ErrRateLimited
	}
	table, err := tables.Work.Direct().Tables.Find(ctx, tableID)
	if err != nil {
		return seating.Table{}, err
	}
	if table.InviteCode != inviteCode && table.ChairOf(visitor.ID) == 0 {
		return seating.Table{}, ErrTableNotFound
	}
	if err := tables.requireOpenShow(ctx, table.ShowID); err != nil {
		return seating.Table{}, err
	}
	if err := tables.Door.Check(ctx, table.ShowID, visitor.ID); err != nil {
		return seating.Table{}, err
	}
	var changed seating.Table
	err = tables.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		changed, err = moveGuest(ctx, stores, tableID, chairNumber, visitor.ID)
		return err
	})
	return changed, err
}

// LeaveSeat does nothing for a guest who has no seat there. After a show nobody
// leaves: the seat is part of the ticket stub.
func (tables Tables) LeaveSeat(ctx context.Context, visitor guest.Guest, tableID string) error {
	if !tables.Limiter.Allow(ctx, limitSeatChanges, visitor.ID) {
		return ErrRateLimited
	}
	table, err := tables.Work.Direct().Tables.Find(ctx, tableID)
	if err != nil {
		return err
	}
	if table.ChairOf(visitor.ID) == 0 {
		return nil
	}
	if err := tables.requireOpenShow(ctx, table.ShowID); err != nil {
		return err
	}
	return tables.freeSeat(ctx, tableID, visitor.ID)
}

func (tables Tables) freeSeat(ctx context.Context, tableID, guestID string) error {
	return tables.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		return removeSeat(ctx, stores, tableID, guestID)
	})
}

func removeSeat(ctx context.Context, stores Stores, tableID, guestID string) error {
	if err := stores.Guests.Lock(ctx, guestID); err != nil {
		return err
	}
	if err := stores.Tables.Lock(ctx, tableID); err != nil {
		return err
	}
	if err := stores.Tables.RemoveSeat(ctx, tableID, guestID); err != nil {
		return err
	}
	return announceTables(ctx, stores, tableID)
}

// moveGuest gives a guest a chair and frees the one they had. When the chair is
// gone the transaction is rolled back, so nobody ends up standing.
func moveGuest(ctx context.Context, stores Stores, tableID string, wantedChair int, guestID string) (seating.Table, error) {
	if err := stores.Guests.Lock(ctx, guestID); err != nil {
		return seating.Table{}, err
	}
	target, err := stores.Tables.Find(ctx, tableID)
	if err != nil {
		return seating.Table{}, err
	}
	previousID, err := stores.Tables.SeatedAt(ctx, target.ShowID, guestID)
	if err != nil {
		return seating.Table{}, err
	}
	changedIDs := []string{tableID}
	if previousID != "" && previousID != tableID {
		changedIDs = append(changedIDs, previousID)
	}
	if err := stores.Tables.Lock(ctx, changedIDs...); err != nil {
		return seating.Table{}, err
	}
	if target, err = stores.Tables.Find(ctx, tableID); err != nil {
		return seating.Table{}, err
	}
	chair, err := target.ChooseChair(wantedChair, guestID)
	if err != nil {
		return seating.Table{}, err
	}
	if target.ChairOf(guestID) == chair {
		return target, nil
	}
	if previousID != "" {
		if err := stores.Tables.RemoveSeat(ctx, previousID, guestID); err != nil {
			return seating.Table{}, err
		}
	}
	if err := stores.Tables.AddSeat(ctx, target, chair, guestID); err != nil {
		return seating.Table{}, err
	}
	if err := announceTables(ctx, stores, changedIDs...); err != nil {
		return seating.Table{}, err
	}
	return stores.Tables.Find(ctx, tableID)
}

// announceTables expects the tables to be locked by the caller.
func announceTables(ctx context.Context, stores Stores, tableIDs ...string) error {
	for _, tableID := range tableIDs {
		table, err := stores.Tables.Touch(ctx, tableID)
		if err != nil {
			return err
		}
		if err := stores.Announcer.TableChanged(ctx, table); err != nil {
			return err
		}
	}
	return nil
}

func (tables Tables) requireOpenShow(ctx context.Context, showID string) error {
	timeline, err := tables.Shows.Find(ctx, showID)
	if err != nil {
		return err
	}
	if timeline.IsOver(tables.Clock.Now()) {
		return ErrShowOver
	}
	return nil
}
