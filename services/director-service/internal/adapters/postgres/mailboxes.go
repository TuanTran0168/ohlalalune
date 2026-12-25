package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type mailboxStore struct{ connection database.Queryer }

func (store mailboxStore) Put(ctx context.Context, mailbox notice.Mailbox, challenge notice.Challenge) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO mailboxes (guest_id, address, time_zone, off_code, code_hash, code_expires_at) VALUES ($1, $2, $3, $4, $5, $6)
		 ON CONFLICT (guest_id) DO UPDATE SET address = EXCLUDED.address, time_zone = EXCLUDED.time_zone, off_code = EXCLUDED.off_code,
		     is_confirmed = false, code_hash = EXCLUDED.code_hash, code_expires_at = EXCLUDED.code_expires_at, code_attempts = 0`,
		mailbox.GuestID, mailbox.Address, mailbox.TimeZone, mailbox.OffCode, challenge.CodeHash, challenge.ExpiresAt)
	return err
}

func (store mailboxStore) Find(ctx context.Context, guestID string) (notice.Mailbox, error) {
	found := notice.Mailbox{GuestID: guestID}
	err := store.connection.QueryRow(ctx, `SELECT address, time_zone, off_code, is_confirmed FROM mailboxes WHERE guest_id = $1`, guestID).
		Scan(&found.Address, &found.TimeZone, &found.OffCode, &found.IsConfirmed)
	return found, orNotFound(err, notice.ErrNoMailbox)
}

func (store mailboxStore) CountAttempt(ctx context.Context, guestID string) (challenge notice.Challenge, err error) {
	err = store.connection.QueryRow(ctx,
		`UPDATE mailboxes SET code_attempts = code_attempts + 1 WHERE guest_id = $1 RETURNING code_hash, code_expires_at, code_attempts`, guestID).
		Scan(&challenge.CodeHash, &challenge.ExpiresAt, &challenge.Attempts)
	return challenge, orNotFound(err, notice.ErrNoMailbox)
}

func (store mailboxStore) Confirm(ctx context.Context, guestID string) error {
	// The code works once: it is over the moment it was right.
	_, err := store.connection.Exec(ctx, `UPDATE mailboxes SET is_confirmed = true, code_expires_at = '-infinity' WHERE guest_id = $1`, guestID)
	return err
}

func (store mailboxStore) Remove(ctx context.Context, guestID string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM mailboxes WHERE guest_id = $1`, guestID)
	return err
}

func (store mailboxStore) RemoveByOffCode(ctx context.Context, offCode string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM mailboxes WHERE off_code = $1`, offCode)
	return err
}

// Letters reads notices as letters, for the postman.
type Letters struct{ Pool *pgxpool.Pool }

func (letters Letters) Take(ctx context.Context, now, nextAttempt time.Time, limit int) ([]application.Letter, error) {
	// Also when the guest removed the address in the meantime.
	if _, err := letters.Pool.Exec(ctx,
		`UPDATE notices SET mail_state = 'given_up' WHERE mail_state = 'waiting' AND (useful_until <= $1
		     OR NOT EXISTS (SELECT FROM mailboxes WHERE mailboxes.guest_id = notices.guest_id AND is_confirmed))`, now); err != nil {
		return nil, err
	}
	rows, err := letters.Pool.Query(ctx,
		`WITH taken AS (
		     UPDATE notices SET mail_attempts = mail_attempts + 1, next_attempt_at = $2 WHERE id IN (
		         SELECT id FROM notices WHERE mail_state = 'waiting' AND next_attempt_at <= $1 ORDER BY next_attempt_at, id LIMIT $3 FOR UPDATE SKIP LOCKED)
		     RETURNING id, guest_id, show_id, kind, subject, mail_attempts
		 )
		 SELECT taken.id::text, kind, show_id::text, title, subject, starts_at, address, time_zone, off_code, mail_attempts
		 FROM taken JOIN shows ON shows.id = show_id JOIN mailboxes USING (guest_id) WHERE is_confirmed`, now, nextAttempt, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.Letter])
}

func (letters Letters) Postpone(ctx context.Context, noticeID string, until time.Time) error {
	_, err := letters.Pool.Exec(ctx, `UPDATE notices SET next_attempt_at = $2 WHERE id = $1 AND mail_state = 'waiting'`, noticeID, until)
	return err
}

func (letters Letters) MarkSent(ctx context.Context, noticeID string) error {
	return letters.end(ctx, noticeID, "sent")
}

func (letters Letters) GiveUp(ctx context.Context, noticeID string) error {
	return letters.end(ctx, noticeID, "given_up")
}

func (letters Letters) end(ctx context.Context, noticeID, state string) error {
	_, err := letters.Pool.Exec(ctx, `UPDATE notices SET mail_state = $2 WHERE id = $1 AND mail_state = 'waiting'`, noticeID, state)
	return err
}
