package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type staffStore struct{ connection database.Queryer }

func (store staffStore) Insert(ctx context.Context, member staff.Member, passwordHash string) error {
	_, err := store.connection.Exec(ctx, `INSERT INTO staff_accounts (id, username, password_hash, role) VALUES ($1, $2, $3, $4)`,
		member.ID, member.Username, passwordHash, member.Role)
	if database.HasCode(err, database.CodeUniqueViolation) {
		return application.ErrUsernameTaken
	}
	return err
}

func (store staffStore) FindByUsername(ctx context.Context, username string) (member staff.Member, passwordHash string, err error) {
	err = store.connection.QueryRow(ctx, `SELECT id::text, username, role, password_hash FROM staff_accounts WHERE username = $1 AND is_active`, username).
		Scan(&member.ID, &member.Username, &member.Role, &passwordHash)
	return member, passwordHash, orNotFound(err, application.ErrStaffUnknown)
}

func (store staffStore) OpenSession(ctx context.Context, staffID string, tokenHash []byte, expiresAt time.Time) error {
	_, err := store.connection.Exec(ctx, `INSERT INTO staff_sessions (token_hash, staff_id, expires_at) VALUES ($1, $2, $3)`, tokenHash, staffID, expiresAt)
	return err
}

func (store staffStore) FindBySession(ctx context.Context, tokenHash []byte, now time.Time) (member staff.Member, err error) {
	err = store.connection.QueryRow(ctx,
		`SELECT id::text, username, role FROM staff_sessions JOIN staff_accounts ON id = staff_id WHERE token_hash = $1 AND expires_at > $2 AND is_active`, tokenHash, now).
		Scan(&member.ID, &member.Username, &member.Role)
	return member, orNotFound(err, application.ErrStaffUnknown)
}

func (store staffStore) CloseSession(ctx context.Context, tokenHash []byte) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM staff_sessions WHERE token_hash = $1`, tokenHash)
	return err
}

func (store staffStore) ForgetSessions(ctx context.Context, expiredBefore time.Time) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM staff_sessions WHERE expires_at <= $1`, expiredBefore)
	return err
}

func (store staffStore) RecordAction(ctx context.Context, staffID string, action application.StaffAction) error {
	_, err := store.connection.Exec(ctx, `INSERT INTO staff_actions (staff_id, action, subject, details, created_at) VALUES ($1, $2, $3, $4, $5)`,
		staffID, action.Action, action.Subject, action.Details, action.CreatedAt)
	return err
}

const maximumListedActions = 100

func (store staffStore) ListActions(ctx context.Context) ([]application.StaffAction, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT username, action, subject, details, staff_actions.created_at FROM staff_actions JOIN staff_accounts ON staff_accounts.id = staff_id
		 ORDER BY staff_actions.id DESC LIMIT $1`, maximumListedActions)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.StaffAction])
}

// House reads what the staff sees: every show with its tickets counted.
type House struct{ Pool *pgxpool.Pool }

const maximumHouseShows = 60

func (house House) ListHouse(ctx context.Context) ([]application.HouseShow, error) {
	rows, err := house.Pool.Query(ctx,
		`WITH listed AS (
		     SELECT id, timeline FROM shows ORDER BY status = 'scheduled' DESC, starts_at DESC LIMIT $1
		 ), counted AS (
		     SELECT show_id,
		         count(*) FILTER (WHERE status = 'awaiting_payment')::int AS awaiting,
		         count(*) FILTER (WHERE status = 'issued')::int AS issued,
		         count(*) FILTER (WHERE status = 'issued' AND admitted_at IS NOT NULL)::int AS admitted,
		         count(*) FILTER (WHERE status = 'refunding')::int AS refunding,
		         count(*) FILTER (WHERE status = 'refund_failed')::int AS refund_failed
		     FROM ticket_orders WHERE show_id IN (SELECT id FROM listed) GROUP BY show_id
		 )
		 SELECT timeline, price_points, coalesce(price_vnd, 0), capacity, held, is_open,
		     coalesce(awaiting, 0), coalesce(issued, 0), coalesce(admitted, 0), coalesce(refunding, 0), coalesce(refund_failed, 0),
		     EXISTS (SELECT FROM show_encores WHERE show_id = listed.id AND performance->'source'->>'kind' = $2)
		     OR EXISTS (SELECT FROM show_requestable_performances WHERE show_id = listed.id AND performance->'source'->>'kind' = $2)
		 FROM listed LEFT JOIN ticket_sales ON ticket_sales.show_id = listed.id LEFT JOIN counted ON counted.show_id = listed.id`, maximumHouseShows, show.SourceYouTube)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (application.HouseShow, error) {
		var (
			item           application.HouseShow
			stored         contracts.Timeline
			points         *int64
			vnd            int64
			capacity, held *int
			isOpen         *bool
		)
		if err := row.Scan(&stored, &points, &vnd, &capacity, &held, &isOpen, &item.Awaiting, &item.Issued, &item.Admitted, &item.Refunding, &item.RefundFailed, &item.HasHiddenVideo); err != nil {
			return item, err
		}
		item.Timeline = contractmapping.ToTimeline(stored)
		if points != nil {
			item.Sale = &ticketing.Sale{ShowID: stored.ShowID, Points: *points, VND: vnd, Capacity: *capacity, Held: *held, IsOpen: *isOpen}
		}
		return item, nil
	})
}
