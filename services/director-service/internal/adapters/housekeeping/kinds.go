// Package housekeeping lets the rules in housekeeping.yaml ask for tidying that
// needs the use cases of the Director, and not only its tables.
package housekeeping

import (
	"context"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
)

func Kinds(maintenance application.Maintenance, songs application.GuestSongs) housekeeping.Kinds {
	return housekeeping.Kinds{
		"director.free_abandoned_seats": housekeeping.Aged(maintenance.FreeAbandonedSeats),
		"director.retire_empty_tables":  housekeeping.Aged(maintenance.RetireEmptyTables),
		"director.return_to_house_songs": housekeeping.Plain(func(ctx context.Context, _ time.Time) (int64, error) {
			return 0, songs.ReturnRooms(ctx)
		}),
	}
}
