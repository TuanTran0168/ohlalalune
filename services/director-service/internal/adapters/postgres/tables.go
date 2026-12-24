package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type tableStore struct{ connection database.Queryer }

func (store tableStore) Create(ctx context.Context, table seating.Table) (seating.Table, error) {
	err := store.connection.QueryRow(ctx,
		`WITH next AS (
		     INSERT INTO show_table_counters (show_id, last_number) VALUES ($2, 1)
		     ON CONFLICT (show_id) DO UPDATE SET last_number = show_table_counters.last_number + 1
		     RETURNING last_number
		 )
		 INSERT INTO show_tables (id, show_id, table_number, position, area_id, invite_code)
		 SELECT $1, $2, last_number, $3, $4, $5 FROM next
		 RETURNING table_number`,
		table.ID, table.ShowID, table.Position, table.AreaID, table.InviteCode).Scan(&table.Number)
	if database.HasCode(err, database.CodeForeignKeyViolation, database.CodeInvalidText) {
		return table, application.ErrShowNotFound
	}
	return table, err
}

const selectTable = `SELECT id::text, show_id::text, revision, table_number, position, area_id, invite_code FROM show_tables WHERE `

func (store tableStore) Find(ctx context.Context, tableID string) (seating.Table, error) {
	return store.find(ctx, selectTable+`id = $1`, tableID)
}

func (store tableStore) FindByInviteCode(ctx context.Context, inviteCode string) (seating.Table, error) {
	return store.find(ctx, selectTable+`invite_code = $1`, inviteCode)
}

func (store tableStore) find(ctx context.Context, query, argument string) (seating.Table, error) {
	var table seating.Table
	err := store.connection.QueryRow(ctx, query, argument).
		Scan(&table.ID, &table.ShowID, &table.Revision, &table.Number, &table.Position, &table.AreaID, &table.InviteCode)
	if err != nil {
		return table, orNotFound(err, application.ErrTableNotFound)
	}
	rows, err := store.connection.Query(ctx,
		`SELECT chair_number, guest_id::text, display_name FROM seat_assignments JOIN guests ON guests.id = guest_id WHERE table_id = $1 ORDER BY chair_number`, table.ID)
	if err != nil {
		return table, err
	}
	table.Seats, err = pgx.CollectRows(rows, pgx.RowToStructByPos[seating.Seat])
	return table, err
}

func (store tableStore) SeatedAt(ctx context.Context, showID, guestID string) (string, error) {
	var tableID string
	err := store.connection.QueryRow(ctx, `SELECT table_id::text FROM seat_assignments WHERE show_id = $1 AND guest_id = $2`, showID, guestID).Scan(&tableID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return tableID, err
}

func (store tableStore) Lock(ctx context.Context, tableIDs ...string) error {
	_, err := store.connection.Exec(ctx, `SELECT 1 FROM show_tables WHERE id = ANY($1::uuid[]) ORDER BY id FOR NO KEY UPDATE`, tableIDs)
	return orNotFound(err, application.ErrTableNotFound)
}

func (store tableStore) AddSeat(ctx context.Context, table seating.Table, chairNumber int, guestID string) error {
	result, err := store.connection.Exec(ctx,
		`INSERT INTO seat_assignments (show_id, table_id, chair_number, guest_id) VALUES ($1, $2, $3, $4) ON CONFLICT (table_id, chair_number) DO NOTHING`,
		table.ShowID, table.ID, chairNumber, guestID)
	if err == nil && result.RowsAffected() == 0 {
		return seating.ErrChairTaken
	}
	return err
}

func (store tableStore) RemoveSeat(ctx context.Context, tableID, guestID string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM seat_assignments WHERE table_id = $1 AND guest_id = $2`, tableID, guestID)
	return err
}

func (store tableStore) Touch(ctx context.Context, tableID string) (seating.Table, error) {
	if _, err := store.connection.Exec(ctx, `UPDATE show_tables SET revision = revision + 1, changed_at = now() WHERE id = $1`, tableID); err != nil {
		return seating.Table{}, orNotFound(err, application.ErrTableNotFound)
	}
	return store.Find(ctx, tableID)
}

func (store tableStore) ListIDs(ctx context.Context, showID string) ([]string, error) {
	return store.listIDs(ctx, `SELECT id::text FROM show_tables WHERE show_id = $1`, showID)
}

func (store tableStore) ListSeatedTables(ctx context.Context, guestID string) ([]string, error) {
	return store.listIDs(ctx,
		`SELECT table_id::text FROM seat_assignments JOIN shows ON shows.id = show_id WHERE guest_id = $1 AND retired_at IS NULL`, guestID)
}

func (store tableStore) listIDs(ctx context.Context, query, argument string) ([]string, error) {
	rows, err := store.connection.Query(ctx, query, argument)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

const maximumAbandonedSeats = 1000

// ListAbandonedSeats only looks at always-open rooms: in a normal show the seat
// is part of the ticket stub.
func (store tableStore) ListAbandonedSeats(ctx context.Context, lastSeenBefore time.Time) ([]application.AbandonedSeat, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT table_id::text, guest_id::text FROM seat_assignments
		 JOIN shows ON shows.id = show_id JOIN guests ON guests.id = guest_id
		 WHERE mode = 'loop' AND retired_at IS NULL AND last_seen_at < $1 LIMIT $2`, lastSeenBefore, maximumAbandonedSeats)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.AbandonedSeat])
}

const maximumEmptyTables = 1000

func (store tableStore) ListEmpty(ctx context.Context, unchangedSince time.Time) ([]application.EmptyTable, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT show_id::text, show_tables.id::text FROM show_tables JOIN shows ON shows.id = show_id
		 WHERE mode = 'loop' AND retired_at IS NULL AND changed_at < $1
		   AND NOT EXISTS (SELECT 1 FROM seat_assignments WHERE table_id = show_tables.id) LIMIT $2`, unchangedSince, maximumEmptyTables)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.EmptyTable])
}

// DeleteEmpty locks the table first, like everybody who sits down. Only then is
// it certain what the other transaction did.
func (store tableStore) DeleteEmpty(ctx context.Context, tableID string) (isDeleted bool, err error) {
	if _, err := store.connection.Exec(ctx, `SELECT 1 FROM show_tables WHERE id = $1 FOR UPDATE`, tableID); err != nil {
		return false, err
	}
	result, err := store.connection.Exec(ctx,
		`DELETE FROM show_tables WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM seat_assignments WHERE table_id = $1)`, tableID)
	return err == nil && result.RowsAffected() > 0, err
}
