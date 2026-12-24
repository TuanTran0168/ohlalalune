package application

import (
	"context"
	"errors"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

// Door checks tickets. Shows without a sale are open to everybody.
type Door struct {
	Work  UnitOfWork
	Sales SaleReader
	Clock Clock
}

// Check lets a guest who holds a ticket look and prepare, without using it.
func (door Door) Check(ctx context.Context, showID, guestID string) error {
	isFree, err := door.isFree(ctx, showID)
	if err != nil || isFree {
		return err
	}
	order, exists, err := door.Work.Direct().Tickets.FindCurrentOrder(ctx, showID, guestID)
	if err != nil {
		return err
	}
	if !exists || order.Status != ticketing.StatusIssued {
		return ticketing.ErrTicketRequired
	}
	return nil
}

// Identify finds out who is asking. It is only called when that matters.
type Identify func(ctx context.Context) (guestID string, err error)

// CheckVisitor is for pages that need no session while the show is free.
func (door Door) CheckVisitor(ctx context.Context, showID string, identify Identify) error {
	isFree, err := door.isFree(ctx, showID)
	if err != nil || isFree {
		return err
	}
	guestID, err := identify(ctx)
	if errors.Is(err, ErrGuestUnknown) {
		return ticketing.ErrTicketRequired
	}
	if err != nil {
		return err
	}
	return door.Check(ctx, showID, guestID)
}

// Enter tears the ticket. Coming back later needs no other one.
func (door Door) Enter(ctx context.Context, showID, guestID string) error {
	isFree, err := door.isFree(ctx, showID)
	if err != nil || isFree {
		return err
	}
	hasTicket, err := door.Work.Direct().Tickets.TearTicket(ctx, showID, guestID, door.Clock.Now())
	if err == nil && !hasTicket {
		return ticketing.ErrTicketRequired
	}
	return err
}

func (door Door) isFree(ctx context.Context, showID string) (bool, error) {
	_, err := door.Sales.FindSale(ctx, showID)
	if errors.Is(err, ticketing.ErrNoSale) {
		return true, nil
	}
	return false, err
}
