package application

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

const (
	maintenanceEvery    = time.Hour
	seatKeptWithoutSign = 12 * time.Hour
	outboxKeptFor       = 24 * time.Hour
	maintenanceLimit    = 10 * time.Minute
)

type OutboxCleaner interface {
	DeletePublished(ctx context.Context, before time.Time) (int64, error)
}

// Maintenance forgets what no longer has a purpose. Every step may run on
// several instances at once without harm.
type Maintenance struct {
	Work   UnitOfWork
	Tables Tables
	Outbox OutboxCleaner
	Clock  Clock
	Logger *slog.Logger
}

func (maintenance Maintenance) Run(ctx context.Context) error {
	ticker := time.NewTicker(maintenanceEvery)
	defer ticker.Stop()
	for {
		if err := maintenance.Tidy(ctx); err != nil && ctx.Err() == nil {
			maintenance.Logger.Warn("maintenance was not completed", "error", err)
		}
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
	}
}

func (maintenance Maintenance) Tidy(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, maintenanceLimit)
	defer cancel()
	now := maintenance.Clock.Now()
	_, outboxErr := maintenance.Outbox.DeletePublished(ctx, now.Add(-outboxKeptFor))
	seats, seatsErr := maintenance.Work.Direct().Tables.ListAbandonedSeats(ctx, now.Add(-seatKeptWithoutSign))
	for _, seat := range seats {
		seatsErr = errors.Join(seatsErr, maintenance.Tables.freeSeat(ctx, seat.TableID, seat.GuestID))
	}
	_, guestsErr := maintenance.Work.Direct().Guests.Forget(ctx, now.Add(-guest.ForgetAfter))
	return errors.Join(outboxErr, seatsErr, guestsErr)
}
