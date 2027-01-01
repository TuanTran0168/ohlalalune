package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type favouriteStore struct{ connection database.Queryer }

func (store favouriteStore) Put(ctx context.Context, guestID string, song application.FavouriteSong, now time.Time, most int) (favouriteID string, err error) {
	// The title follows what the house calls the song now. Two presses at the very
	// same moment may keep one song too many, which hurts nobody.
	err = store.connection.QueryRow(ctx,
		`INSERT INTO favourite_songs (guest_id, song_key, title, artist, liked_at)
		 SELECT $1, $2, $3, $4, $5 WHERE (SELECT count(*) FROM favourite_songs WHERE guest_id = $1 AND song_key <> $2) < $6
		 ON CONFLICT (guest_id, song_key) DO UPDATE SET title = EXCLUDED.title, artist = EXCLUDED.artist
		 RETURNING id::text`, guestID, song.Key, song.Title, song.Artist, now, most).Scan(&favouriteID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", application.ErrTooManyFavourites
	}
	return favouriteID, err
}

func (store favouriteStore) Remove(ctx context.Context, guestID, favouriteID string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM favourite_songs WHERE guest_id = $1 AND id = $2`, guestID, favouriteID)
	return orNotFound(err, application.ErrSongNotFound)
}

func (store favouriteStore) ListFor(ctx context.Context, guestID string) ([]application.FavouriteSong, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT id::text, song_key, title, artist FROM favourite_songs WHERE guest_id = $1 ORDER BY liked_at DESC, id`, guestID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.FavouriteSong])
}
