package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type guestSongStore struct{ connection database.Queryer }

func (store guestSongStore) Insert(ctx context.Context, owner application.GuestSongOwner, now time.Time) error {
	_, err := store.connection.Exec(ctx, `INSERT INTO guest_songs (request_id, show_id, guest_id, requested_at) VALUES ($1, $2, $3, $4)`,
		owner.RequestID, owner.ShowID, owner.GuestID, now)
	return err
}

func (store guestSongStore) ListOwn(ctx context.Context, showID, guestID string) ([]string, error) {
	rows, err := store.connection.Query(ctx, `SELECT request_id::text FROM guest_songs WHERE show_id = $1 AND guest_id = $2`, showID, guestID)
	if err != nil {
		return nil, orNotFound(err, application.ErrRoomNotFound)
	}
	own, err := pgx.CollectRows(rows, pgx.RowTo[string])
	return own, orNotFound(err, application.ErrRoomNotFound)
}

func (store guestSongStore) Forget(ctx context.Context, before time.Time) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM guest_songs WHERE requested_at < $1`, before)
	return err
}
