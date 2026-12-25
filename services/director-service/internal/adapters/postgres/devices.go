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

type deviceStore struct{ connection database.Queryer }

func (store deviceStore) Put(ctx context.Context, device notice.Device, now time.Time, keep int) (isNew bool, err error) {
	// A browser whose cookie is gone comes back as another guest. A row that was
	// just made has no version before it, which is what xmax tells.
	err = store.connection.QueryRow(ctx,
		`INSERT INTO devices (guest_id, endpoint, public_key, secret, time_zone, seen_at) VALUES ($1, $2, $3, $4, $5, $6)
		 ON CONFLICT (endpoint) DO UPDATE SET guest_id = EXCLUDED.guest_id, public_key = EXCLUDED.public_key, secret = EXCLUDED.secret,
		     time_zone = EXCLUDED.time_zone, seen_at = EXCLUDED.seen_at
		 RETURNING xmax = 0`,
		device.GuestID, device.Endpoint, device.PublicKey, device.Secret, device.TimeZone, now).Scan(&isNew)
	if err != nil || !isNew {
		return false, err
	}
	_, err = store.connection.Exec(ctx,
		`DELETE FROM devices WHERE guest_id = $1 AND id NOT IN (SELECT id FROM devices WHERE guest_id = $1 ORDER BY seen_at DESC, id DESC LIMIT $2)`,
		device.GuestID, keep)
	return true, err
}

func (store deviceStore) Remove(ctx context.Context, guestID, endpoint string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM devices WHERE guest_id = $1 AND endpoint = $2`, guestID, endpoint)
	return err
}

// Pushes reads notices as they go to devices, for the courier.
type Pushes struct{ Pool *pgxpool.Pool }

func (pushes Pushes) Take(ctx context.Context, now, nextAttempt time.Time, limit int) ([]application.Push, error) {
	if _, err := pushes.Pool.Exec(ctx, `DELETE FROM pushes WHERE useful_until <= $1 AND next_attempt_at <= $1`, now); err != nil {
		return nil, err
	}
	rows, err := pushes.Pool.Query(ctx,
		`WITH taken AS (
		     UPDATE pushes SET attempts = attempts + 1, next_attempt_at = $2 WHERE (notice_id, device_id) IN (
		         SELECT notice_id, device_id FROM pushes WHERE next_attempt_at <= $1 ORDER BY next_attempt_at, notice_id, device_id LIMIT $3 FOR UPDATE SKIP LOCKED)
		     RETURNING notice_id, device_id, attempts, useful_until
		 )
		 SELECT notice_id::text, kind, show_id::text, title, subject, starts_at, taken.useful_until, taken.attempts,
		        devices.id::text, devices.guest_id::text, endpoint, public_key, secret, time_zone
		 FROM taken JOIN notices ON notices.id = notice_id JOIN shows ON shows.id = show_id JOIN devices ON devices.id = device_id`, now, nextAttempt, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (push application.Push, err error) {
		device := &push.Device
		err = row.Scan(&push.NoticeID, &push.Kind, &push.ShowID, &push.ShowTitle, &push.Subject, &push.StartsAt, &push.UsefulUntil, &push.Attempts,
			&device.ID, &device.GuestID, &device.Endpoint, &device.PublicKey, &device.Secret, &device.TimeZone)
		return push, err
	})
}

func (pushes Pushes) Postpone(ctx context.Context, push application.Push, until time.Time) error {
	_, err := pushes.Pool.Exec(ctx, `UPDATE pushes SET next_attempt_at = $3 WHERE notice_id = $1 AND device_id = $2`, push.NoticeID, push.Device.ID, until)
	return err
}

func (pushes Pushes) Finish(ctx context.Context, push application.Push) error {
	_, err := pushes.Pool.Exec(ctx, `DELETE FROM pushes WHERE notice_id = $1 AND device_id = $2`, push.NoticeID, push.Device.ID)
	return err
}

func (pushes Pushes) Forget(ctx context.Context, deviceID string) error {
	_, err := pushes.Pool.Exec(ctx, `DELETE FROM devices WHERE id = $1`, deviceID)
	return err
}
