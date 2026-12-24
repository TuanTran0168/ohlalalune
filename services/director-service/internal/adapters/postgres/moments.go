package postgres

import (
	"context"
	"encoding/json"
	"time"

	"github.com/jackc/pgx/v5"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type momentStore struct{ connection database.Queryer }

// Record joins the shows that still exist, so one that was deleted cannot make
// a whole batch fail.
func (store momentStore) Record(ctx context.Context, moments []application.Moment) error {
	showIDs, times, pulses := make([]string, len(moments)), make([]time.Time, len(moments)), make([]string, len(moments))
	for index, moment := range moments {
		pulse, err := json.Marshal(contractmapping.Pulse(moment))
		if err != nil {
			return err
		}
		showIDs[index], times[index], pulses[index] = moment.ShowID, moment.At, string(pulse)
	}
	_, err := store.connection.Exec(ctx,
		`INSERT INTO show_moments (show_id, at, pulse)
		 SELECT felt.show_id, felt.at, felt.pulse FROM unnest($1::uuid[], $2::timestamptz[], $3::text[]::jsonb[]) WITH ORDINALITY AS felt (show_id, at, pulse, position)
		 JOIN shows ON shows.id = felt.show_id
		 ORDER BY felt.position
		 ON CONFLICT DO NOTHING`, showIDs, times, pulses)
	return err
}

// maximumMoments is a little more than ten hours.
const maximumMoments = 20_000

func (store momentStore) List(ctx context.Context, showID string) ([]application.Moment, error) {
	rows, err := store.connection.Query(ctx, `SELECT at, pulse FROM show_moments WHERE show_id = $1 ORDER BY at LIMIT $2`, showID, maximumMoments)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (application.Moment, error) {
		var (
			at    time.Time
			pulse contracts.RoomPulse
		)
		err := row.Scan(&at, &pulse)
		return contractmapping.ToMoment(showID, at, pulse), err
	})
}

func (store momentStore) LargestShare(ctx context.Context, showID, gesture string, since time.Time) (share float64, err error) {
	err = store.connection.QueryRow(ctx,
		`SELECT coalesce(max((pulse->'gestures'->$2->>'share')::float8), 0) FROM show_moments WHERE show_id = $1 AND at >= $3`, showID, gesture, since).Scan(&share)
	return share, err
}
