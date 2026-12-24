package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Leases uses the clock of the database, so instances whose own clocks differ
// still agree on when a lease ends.
type Leases struct{ Pool *pgxpool.Pool }

func (leases Leases) Acquire(ctx context.Context, showID, holderID string, duration time.Duration) (bool, error) {
	var holder string
	err := leases.Pool.QueryRow(ctx,
		`INSERT INTO show_leases (show_id, holder_id, expires_at) VALUES ($1, $2, now() + $3::interval)
		 ON CONFLICT (show_id) DO UPDATE SET holder_id = EXCLUDED.holder_id, expires_at = EXCLUDED.expires_at
		     WHERE show_leases.holder_id = EXCLUDED.holder_id OR show_leases.expires_at < now()
		 RETURNING holder_id`, showID, holderID, duration).Scan(&holder)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func (leases Leases) Release(ctx context.Context, showID, holderID string) error {
	_, err := leases.Pool.Exec(ctx, `DELETE FROM show_leases WHERE show_id = $1 AND holder_id = $2`, showID, holderID)
	return err
}
