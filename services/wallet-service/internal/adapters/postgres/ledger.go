// Package postgres stores the ledger. Only the wallet connects to this database.
package postgres

import (
	"context"
	"embed"
	"errors"
	"io/fs"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/wallet"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

//go:embed migrations/*.sql
var migrationFiles embed.FS

func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	migrations, err := fs.Sub(migrationFiles, "migrations")
	if err != nil {
		return err
	}
	return database.Migrate(ctx, pool, migrations)
}

type UnitOfWork struct {
	Pool *pgxpool.Pool
	Bell *outbox.Bell
}

func (unit UnitOfWork) Run(ctx context.Context, work func(ctx context.Context, stores application.Stores) error) error {
	return unit.Bell.Transact(ctx, unit.Pool, func(transaction pgx.Tx) error {
		return work(ctx, ledger{transaction})
	})
}

type ledger struct{ connection database.Queryer }

func (ledger ledger) Lock(ctx context.Context, guestID string) (wallet.Wallet, error) {
	if _, err := ledger.connection.Exec(ctx, `INSERT INTO wallets (guest_id) VALUES ($1) ON CONFLICT DO NOTHING`, guestID); err != nil {
		return wallet.Wallet{}, err
	}
	found := wallet.Wallet{GuestID: guestID}
	err := ledger.connection.QueryRow(ctx, `SELECT balance, revision FROM wallets WHERE guest_id = $1 FOR UPDATE`, guestID).Scan(&found.Balance, &found.Revision)
	return found, err
}

func (ledger ledger) FindOutcome(ctx context.Context, commandID string) (outcome wallet.Outcome, exists bool, err error) {
	outcome.ID = commandID
	err = ledger.connection.QueryRow(ctx,
		`SELECT guest_id::text, kind, points, reference_id, decline_reason, balance_after, wallet_revision FROM processed_commands WHERE command_id = $1`, commandID).
		Scan(&outcome.GuestID, &outcome.Kind, &outcome.Points, &outcome.ReferenceID, &outcome.Declined, &outcome.Balance, &outcome.Revision)
	if errors.Is(err, pgx.ErrNoRows) {
		return wallet.Outcome{}, false, nil
	}
	return outcome, err == nil, err
}

func (ledger ledger) FindOpenCharge(ctx context.Context, guestID, referenceID string) (open wallet.OpenCharge, err error) {
	// Charges are negative, so what is left of them is the negated sum.
	err = ledger.connection.QueryRow(ctx,
		`SELECT coalesce(-sum(movement), 0)::bigint FROM ledger_entries WHERE guest_id = $1 AND reference_id = $2 AND kind <> 'gift'`, guestID, referenceID).
		Scan(&open.Points)
	return open, err
}

func (ledger ledger) Save(ctx context.Context, changed wallet.Wallet, outcome wallet.Outcome) error {
	if _, err := ledger.connection.Exec(ctx,
		`INSERT INTO processed_commands (command_id, guest_id, kind, points, reference_id, decline_reason, balance_after, wallet_revision) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		outcome.ID, outcome.GuestID, outcome.Kind, outcome.Points, outcome.ReferenceID, outcome.Declined, outcome.Balance, outcome.Revision,
	); err != nil || !outcome.IsApplied() {
		return err
	}
	if _, err := ledger.connection.Exec(ctx,
		`INSERT INTO ledger_entries (command_id, guest_id, kind, movement, balance_after, reference_id) VALUES ($1, $2, $3, $4, $5, $6)`,
		outcome.ID, outcome.GuestID, outcome.Kind, outcome.Movement(), outcome.Balance, outcome.ReferenceID,
	); err != nil {
		return err
	}
	_, err := ledger.connection.Exec(ctx, `UPDATE wallets SET balance = $2, revision = $3 WHERE guest_id = $1`, changed.GuestID, changed.Balance, changed.Revision)
	return err
}

func (ledger ledger) Announce(ctx context.Context, outcome wallet.Outcome) error {
	event := contracts.WalletEvent{
		WalletMovement: contracts.WalletMovement{
			CommandID: outcome.ID, GuestID: outcome.GuestID, Kind: string(outcome.Kind), Points: outcome.Points, ReferenceID: outcome.ReferenceID,
		},
		Outcome: contracts.WalletApplied, Balance: outcome.Balance, WalletRevision: outcome.Revision,
	}
	if !outcome.IsApplied() {
		event.Outcome, event.DeclineReason = contracts.WalletDeclined, string(outcome.Declined)
	}
	return outbox.Write(ctx, ledger.connection, contracts.TopicWalletEvent, outcome.GuestID, contracts.Message[contracts.WalletEvent]{
		MessageID: uuid.Must(uuid.NewV7()).String(), SchemaVersion: contracts.SchemaVersion,
		OccurredAtMilliseconds: time.Now().UnixMilli(), Data: event,
	})
}

// Audit compares every balance with the sum of its ledger.
type Audit struct {
	Wallets     int64
	Points      int64
	Differences []string // guests whose balance is not the sum of their entries
}

const maximumListedDifferences = 100

func ReadAudit(ctx context.Context, pool *pgxpool.Pool) (Audit, error) {
	var audit Audit
	if err := pool.QueryRow(ctx, `SELECT count(*), coalesce(sum(balance), 0)::bigint FROM wallets`).Scan(&audit.Wallets, &audit.Points); err != nil {
		return audit, err
	}
	rows, err := pool.Query(ctx,
		`SELECT wallets.guest_id::text FROM wallets LEFT JOIN ledger_entries USING (guest_id)
		 GROUP BY wallets.guest_id HAVING wallets.balance <> coalesce(sum(movement), 0) LIMIT $1`, maximumListedDifferences)
	if err != nil {
		return audit, err
	}
	audit.Differences, err = pgx.CollectRows(rows, pgx.RowTo[string])
	return audit, err
}
