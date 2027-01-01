package application

import (
	"context"
	"errors"
	"time"
)

// Maintenance is the tidying that guests must hear about. What only makes a table
// smaller is not here but in housekeeping.yaml, which also says when this is done.
// Several instances may do it at once without harm.
type Maintenance struct {
	Work   UnitOfWork
	Tables Tables
}

// FreeAbandonedSeats lets somebody else sit where a guest gave no sign for long.
func (maintenance Maintenance) FreeAbandonedSeats(ctx context.Context, before time.Time) (freed int64, err error) {
	seats, err := maintenance.Work.Direct().Tables.ListAbandonedSeats(ctx, before)
	for _, seat := range seats {
		if seatErr := maintenance.Tables.freeSeat(ctx, seat.TableID, seat.GuestID); seatErr != nil {
			err = errors.Join(err, seatErr)
			continue
		}
		freed++
	}
	return freed, err
}

// RetireEmptyTables is for rooms that never close: every realtime server remembers
// each of their tables until somebody tells it to forget.
func (maintenance Maintenance) RetireEmptyTables(ctx context.Context, unchangedSince time.Time) (retired int64, err error) {
	tables, err := maintenance.Work.Direct().Tables.ListEmpty(ctx, unchangedSince)
	for _, table := range tables {
		err = errors.Join(err, maintenance.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
			isDeleted, err := stores.Tables.DeleteEmpty(ctx, table.TableID)
			if err != nil || !isDeleted {
				return err
			}
			retired++
			return stores.Announcer.TableRetired(ctx, table.ShowID, table.TableID)
		}))
	}
	return retired, err
}
