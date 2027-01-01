package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type diaryStore struct{ connection database.Queryer }

func (store diaryStore) IsKept(ctx context.Context, guestID string) (isKept bool, err error) {
	err = store.connection.QueryRow(ctx, `SELECT keeps_diary FROM guests WHERE id = $1`, guestID).Scan(&isKept)
	return isKept, orNotFound(err, application.ErrGuestUnknown)
}

func (store diaryStore) Keep(ctx context.Context, guestID string, isKept bool) error {
	_, err := store.connection.Exec(ctx, `UPDATE guests SET keeps_diary = $2 WHERE id = $1`, guestID, isKept)
	return err
}

const diaryColumns = `id::text, song_key, title, artist, show_title, heard_at, times`

func (store diaryStore) ListFor(ctx context.Context, guestID string, most int) ([]application.DiarySong, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT `+diaryColumns+` FROM heard_songs WHERE guest_id = $1 ORDER BY heard_at DESC, id LIMIT $2`, guestID, most)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.DiarySong])
}

func (store diaryStore) Find(ctx context.Context, guestID, songID string) (application.DiarySong, error) {
	rows, err := store.connection.Query(ctx, `SELECT `+diaryColumns+` FROM heard_songs WHERE guest_id = $1 AND id = $2`, guestID, songID)
	if err != nil {
		return application.DiarySong{}, orNotFound(err, application.ErrNotInDiary)
	}
	song, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByPos[application.DiarySong])
	return song, orNotFound(err, application.ErrNotInDiary)
}

func (store diaryStore) Remove(ctx context.Context, guestID, songID string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM heard_songs WHERE guest_id = $1 AND id = $2`, guestID, songID)
	return orNotFound(err, application.ErrNotInDiary)
}

func (store diaryStore) Clear(ctx context.Context, guestID string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM heard_songs WHERE guest_id = $1`, guestID)
	return err
}
