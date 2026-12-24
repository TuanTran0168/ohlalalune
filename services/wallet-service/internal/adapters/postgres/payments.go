package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/payment"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

type PaymentWork struct{ Pool *pgxpool.Pool }

func (work PaymentWork) Run(ctx context.Context, do func(ctx context.Context, stores application.PaymentStores) error) error {
	return pgx.BeginFunc(ctx, work.Pool, func(transaction pgx.Tx) error {
		return do(ctx, paymentStore{transaction})
	})
}

type paymentStore struct{ connection database.Queryer }

const paymentColumns = `id, amount, currency, description, return_path, expires_at, status, close_reason, created_at, session_id, pay_url, charge_id, refunded_at`

// fieldsOf are in the order of paymentColumns.
func fieldsOf(found *payment.Payment) []any {
	return []any{
		&found.ID, &found.Price.Amount, &found.Price.Currency, &found.Description, &found.ReturnPath, &found.ExpiresAt,
		&found.Status, &found.CloseReason, &found.CreatedAt, &found.SessionID, &found.PayURL, &found.ChargeID, &found.RefundedAt,
	}
}

func (store paymentStore) Lock(ctx context.Context, paymentID string) (payment.Payment, error) {
	return findPayment(ctx, store.connection, `SELECT `+paymentColumns+` FROM payments WHERE id = $1 FOR UPDATE`, paymentID)
}

func findPayment(ctx context.Context, connection database.Queryer, query, paymentID string) (found payment.Payment, err error) {
	err = connection.QueryRow(ctx, query, paymentID).Scan(fieldsOf(&found)...)
	if errors.Is(err, pgx.ErrNoRows) {
		err = payment.ErrNotFound
	}
	return found, err
}

func (store paymentStore) Insert(ctx context.Context, asked payment.Payment) (bool, error) {
	result, err := store.connection.Exec(ctx,
		`INSERT INTO payments (id, amount, currency, description, return_path, expires_at, status, close_reason, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING`,
		asked.ID, asked.Price.Amount, asked.Price.Currency, asked.Description, asked.ReturnPath, asked.ExpiresAt, asked.Status, asked.CloseReason, asked.CreatedAt)
	return result.RowsAffected() > 0, err
}

func (store paymentStore) Save(ctx context.Context, changed payment.Payment) error {
	if _, err := store.connection.Exec(ctx,
		`UPDATE payments SET status = $2, close_reason = $3, session_id = $4, pay_url = $5, charge_id = $6, refunded_at = $7 WHERE id = $1`,
		changed.ID, changed.Status, changed.CloseReason, changed.SessionID, changed.PayURL, changed.ChargeID, changed.RefundedAt); err != nil {
		return err
	}
	_, err := store.connection.Exec(ctx, `INSERT INTO payment_trail (payment_id, status, reason) VALUES ($1, $2, $3)`, changed.ID, changed.Status, changed.CloseReason)
	return err
}

func (store paymentStore) Plan(ctx context.Context, paymentID string, dueAt time.Time) error {
	var due *time.Time
	if !dueAt.IsZero() {
		due = &dueAt
	}
	_, err := store.connection.Exec(ctx,
		`UPDATE payments SET due_at = CASE WHEN is_nudged THEN now() ELSE $2 END, failures = 0 WHERE id = $1`, paymentID, due)
	return err
}

func (store paymentStore) Announce(ctx context.Context, changed payment.Payment) error {
	event := contracts.PaymentEvent{
		PaymentID: changed.ID, Status: string(changed.Status), Amount: changed.Price.Amount, Currency: changed.Price.Currency,
	}
	switch changed.Status {
	case payment.StatusOpen:
		event.PayURL = changed.PayURL
	case payment.StatusClosed:
		event.CloseReason = string(changed.CloseReason)
	default:
	}
	return outbox.Write(ctx, store.connection, contracts.TopicPaymentEvent, changed.ID, contracts.Message[contracts.PaymentEvent]{
		MessageID: uuid.Must(uuid.NewV7()).String(), SchemaVersion: contracts.SchemaVersion,
		OccurredAtMilliseconds: time.Now().UnixMilli(), Data: event,
	})
}

// Payments is what is read and planned outside of a transaction.
type Payments struct{ Pool *pgxpool.Pool }

func (payments Payments) Claim(ctx context.Context, now time.Time, lease time.Duration) (claimed application.ClaimedErrand, exists bool, err error) {
	// SKIP LOCKED: instances that look at the same moment find different errands.
	err = payments.Pool.QueryRow(ctx,
		`UPDATE payments SET due_at = $2, is_nudged = false WHERE id = (
		     SELECT id FROM payments WHERE due_at <= $1 ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED
		 ) RETURNING `+paymentColumns+`, failures`, now, now.Add(lease)).
		Scan(append(fieldsOf(&claimed.Payment), &claimed.Failures)...)
	if errors.Is(err, pgx.ErrNoRows) {
		return claimed, false, nil
	}
	return claimed, err == nil, err
}

func (payments Payments) Postpone(ctx context.Context, paymentID string, until time.Time) error {
	_, err := payments.Pool.Exec(ctx, `UPDATE payments SET due_at = $2, failures = failures + 1 WHERE id = $1`, paymentID, until)
	return err
}

// Nudge makes an errand due now. If somebody is on it already, their question may
// have been too early: the mark keeps their Plan from putting it off again.
func (payments Payments) Nudge(ctx context.Context, notice application.Notice) error {
	_, err := payments.Pool.Exec(ctx,
		`UPDATE payments SET is_nudged = true, due_at = now()
		 WHERE id = $1 OR (charge_id = $2 AND $2 <> '')`, notice.PaymentID, notice.ChargeID)
	return err
}

func (payments Payments) Find(ctx context.Context, paymentID string) (payment.Payment, error) {
	return findPayment(ctx, payments.Pool, `SELECT `+paymentColumns+` FROM payments WHERE id = $1`, paymentID)
}

func (payments Payments) ListPaid(ctx context.Context, since time.Time) ([]payment.Payment, error) {
	rows, err := payments.Pool.Query(ctx, `SELECT `+paymentColumns+` FROM payments WHERE created_at >= $1 AND charge_id <> ''`, since)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (found payment.Payment, err error) {
		return found, row.Scan(fieldsOf(&found)...)
	})
}
