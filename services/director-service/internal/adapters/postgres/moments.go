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
// a whole batch fail. The hours are raised by the moments that are new, in the
// same statement: a message that comes twice adds nothing.
func (store momentStore) Record(ctx context.Context, moments []application.Moment) error {
	showIDs, times, pulses := make([]string, len(moments)), make([]time.Time, len(moments)), make([]string, len(moments))
	performanceIDs := make([]*string, len(moments))
	for index, moment := range moments {
		pulse, err := json.Marshal(contractmapping.Pulse(moment))
		if err != nil {
			return err
		}
		showIDs[index], times[index], pulses[index] = moment.ShowID, moment.At, string(pulse)
		if moment.PerformanceID != "" {
			performanceIDs[index] = &moment.PerformanceID
		}
	}
	_, err := store.connection.Exec(ctx,
		`WITH fresh AS (
		     INSERT INTO show_moments (show_id, at, pulse, performance_id)
		     SELECT felt.show_id, felt.at, felt.pulse, felt.performance_id
		     FROM unnest($1::uuid[], $2::timestamptz[], $3::text[]::jsonb[], $4::uuid[]) WITH ORDINALITY AS felt (show_id, at, pulse, performance_id, position)
		     JOIN shows ON shows.id = felt.show_id
		     ORDER BY felt.position
		     ON CONFLICT DO NOTHING
		     RETURNING show_id, date_trunc('hour', at) AS hour, coalesce(performance_id, $5) AS performance_id,
		         audience, applause, flowers, extract(epoch FROM at)::bigint % $6 = 0 AS is_counted
		 )
		 INSERT INTO show_hours (show_id, hour, performance_id, audience_seconds, largest_audience, applause_seconds, flowers)
		 SELECT show_id, hour, performance_id, coalesce(sum(audience) FILTER (WHERE is_counted), 0) * $6, max(audience), sum(applause) * $7, sum(flowers)
		 FROM fresh GROUP BY show_id, hour, performance_id ORDER BY show_id, hour, performance_id
		 ON CONFLICT (show_id, hour, performance_id) DO UPDATE SET
		     audience_seconds = show_hours.audience_seconds + EXCLUDED.audience_seconds,
		     largest_audience = greatest(show_hours.largest_audience, EXCLUDED.largest_audience),
		     applause_seconds = show_hours.applause_seconds + EXCLUDED.applause_seconds,
		     flowers = show_hours.flowers + EXCLUDED.flowers`,
		showIDs, times, pulses, performanceIDs, betweenSongs, int64(application.AudienceCountedEvery.Seconds()), application.MomentLength.Seconds())
	return err
}

// betweenSongs stands where no song has a name to count under.
const betweenSongs = "00000000-0000-0000-0000-000000000000"

func (store momentStore) ForgetRooms(ctx context.Context, before time.Time) error {
	_, err := store.connection.Exec(ctx,
		`WITH rooms AS (SELECT id FROM shows WHERE mode = 'loop'),
		 quiet AS (DELETE FROM show_messages USING rooms WHERE show_id = rooms.id AND at < $1)
		 DELETE FROM show_moments USING rooms WHERE show_id = rooms.id AND at < $1`, before)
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
