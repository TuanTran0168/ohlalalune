package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Leases uses the clock of the database, so instances whose own clocks differ
// still agree on when a lease ends.
type Leases struct{ Pool *pgxpool.Pool }

// Hold leaves alone what others hold, and goes through the rest in one order, so
// that two instances never wait for each other.
func (leases Leases) Hold(ctx context.Context, showIDs []string, holderID string, duration time.Duration) ([]string, error) {
	rows, err := leases.Pool.Query(ctx,
		`INSERT INTO show_leases (show_id, holder_id, expires_at)
		 SELECT wanted.show_id, $2, now() + $3::interval FROM unnest($1::uuid[]) AS wanted (show_id)
		     LEFT JOIN show_leases AS current ON current.show_id = wanted.show_id
		     WHERE current.show_id IS NULL OR current.holder_id = $2 OR current.expires_at < now()
		     ORDER BY wanted.show_id
		 ON CONFLICT (show_id) DO UPDATE SET holder_id = EXCLUDED.holder_id, expires_at = EXCLUDED.expires_at
		     WHERE show_leases.holder_id = EXCLUDED.holder_id OR show_leases.expires_at < now()
		 RETURNING show_id::text`, showIDs, holderID, duration)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func (leases Leases) Release(ctx context.Context, holderID string) error {
	_, err := leases.Pool.Exec(ctx, `DELETE FROM show_leases WHERE holder_id = $1`, holderID)
	return err
}
