package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/songrequest"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type guestStore struct{ connection database.Queryer }

func (store guestStore) Insert(ctx context.Context, newcomer guest.Guest, tokenHash []byte, now time.Time) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO guests (id, display_name, session_token_hash, is_invited, created_at, last_seen_at) VALUES ($1, $2, $3, $4, $5, $5)`,
		newcomer.ID, newcomer.DisplayName, tokenHash, newcomer.IsInvited, now)
	return err
}

func (store guestStore) FindByTokenHash(ctx context.Context, tokenHash []byte) (guest.Guest, error) {
	var found guest.Guest
	err := store.connection.QueryRow(ctx, `SELECT id::text, display_name, is_invited FROM guests WHERE session_token_hash = $1`, tokenHash).
		Scan(&found.ID, &found.DisplayName, &found.IsInvited)
	return found, orNotFound(err, application.ErrGuestUnknown)
}

func (store guestStore) Update(ctx context.Context, changed guest.Guest, now time.Time) error {
	_, err := store.connection.Exec(ctx, `UPDATE guests SET display_name = $2, is_invited = $3, last_seen_at = $4 WHERE id = $1`,
		changed.ID, changed.DisplayName, changed.IsInvited, now)
	return err
}

func (store guestStore) MarkSeen(ctx context.Context, guestID string, now time.Time) error {
	_, err := store.connection.Exec(ctx, `UPDATE guests SET last_seen_at = $2 WHERE id = $1`, guestID, now)
	return err
}

func (store guestStore) Lock(ctx context.Context, guestID string) error {
	var isFound int
	err := store.connection.QueryRow(ctx, `SELECT 1 FROM guests WHERE id = $1 FOR NO KEY UPDATE`, guestID).Scan(&isFound)
	return orNotFound(err, application.ErrGuestUnknown)
}

const forgetBatch = 1000

func (store guestStore) Forget(ctx context.Context, lastSeenBefore time.Time) (int64, error) {
	result, err := store.connection.Exec(ctx,
		`DELETE FROM guests WHERE id IN (
		     SELECT id FROM guests WHERE last_seen_at < $1
		     AND NOT EXISTS (SELECT FROM ticket_orders WHERE guest_id = guests.id AND created_at >= $1) LIMIT $2)`, lastSeenBefore, forgetBatch)
	return result.RowsAffected(), err
}

type songRequestStore struct{ connection database.Queryer }

func (store songRequestStore) Put(ctx context.Context, request application.SongRequest, now time.Time) error {
	// Asking for the same song again keeps the place in the queue.
	_, err := store.connection.Exec(ctx,
		`INSERT INTO song_requests (show_id, guest_id, performance_id, dedication_key, requested_at) VALUES ($1, $2, $3, $4, $5)
		 ON CONFLICT (show_id, guest_id) DO UPDATE SET
		     requested_at = CASE WHEN song_requests.performance_id = EXCLUDED.performance_id THEN song_requests.requested_at ELSE EXCLUDED.requested_at END,
		     performance_id = EXCLUDED.performance_id, dedication_key = EXCLUDED.dedication_key`,
		request.ShowID, request.GuestID, request.PerformanceID, request.DedicationKey, now)
	if database.HasCode(err, database.CodeForeignKeyViolation, database.CodeInvalidText) {
		return songrequest.ErrNotRequestable
	}
	return err
}

func (store songRequestStore) Find(ctx context.Context, showID, guestID string) (application.SongRequest, bool, error) {
	request := application.SongRequest{ShowID: showID, GuestID: guestID}
	err := store.connection.QueryRow(ctx, `SELECT performance_id::text, dedication_key FROM song_requests WHERE show_id = $1 AND guest_id = $2`, showID, guestID).
		Scan(&request.PerformanceID, &request.DedicationKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return request, false, nil
	}
	return request, err == nil, err
}

func (store songRequestStore) Withdraw(ctx context.Context, showID, guestID string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM song_requests WHERE show_id = $1 AND guest_id = $2`, showID, guestID)
	return err
}

func (store songRequestStore) Tally(ctx context.Context, showID string) ([]songrequest.Tally, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT performance_id::text, count(*)::int, min(requested_at) FROM song_requests WHERE show_id = $1 GROUP BY performance_id`, showID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[songrequest.Tally])
}
