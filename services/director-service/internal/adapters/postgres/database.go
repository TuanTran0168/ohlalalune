// Package postgres implements the ports that need PostgreSQL. Only the Director
// connects to this database.
package postgres

import (
	"context"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

//go:embed migrations/*.sql
var migrationFiles embed.FS

const (
	statementTimeout = 5 * time.Second
	lockTimeout      = 2 * time.Second
	connectTimeout   = 5 * time.Second
)

// Connect opens a pool in which no statement can run, or wait, forever.
func Connect(ctx context.Context, databaseURL string, maximumConnections int) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("database address: %w", err)
	}
	config.MaxConns = int32(maximumConnections)
	config.ConnConfig.ConnectTimeout = connectTimeout
	parameters := config.ConnConfig.RuntimeParams
	parameters["application_name"] = "director-service"
	parameters["statement_timeout"] = fmt.Sprint(statementTimeout.Milliseconds())
	parameters["lock_timeout"] = fmt.Sprint(lockTimeout.Milliseconds())
	parameters["idle_in_transaction_session_timeout"] = fmt.Sprint(statementTimeout.Milliseconds())
	return pgxpool.NewWithConfig(ctx, config)
}

// Migrate brings the schema up to date. Several instances may call it at once.
func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	database := stdlib.OpenDBFromPool(pool)
	defer database.Close()
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return err
	}
	directory, err := fs.Sub(migrationFiles, "migrations")
	if err != nil {
		return err
	}
	provider, err := goose.NewProvider(goose.DialectPostgres, database, directory, goose.WithSessionLocker(locker), goose.WithDisableGlobalRegistry(true))
	if err != nil {
		return err
	}
	_, err = provider.Up(ctx)
	return err
}

type queryer interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, arguments ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, arguments ...any) pgx.Row
}

type UnitOfWork struct {
	pool        *pgxpool.Pool
	identifiers application.IdentifierGenerator
	clock       application.Clock
}

func NewUnitOfWork(pool *pgxpool.Pool, identifiers application.IdentifierGenerator, clock application.Clock) *UnitOfWork {
	return &UnitOfWork{pool: pool, identifiers: identifiers, clock: clock}
}

func (unit *UnitOfWork) Run(ctx context.Context, work func(ctx context.Context, stores application.Stores) error) error {
	return pgx.BeginFunc(ctx, unit.pool, func(transaction pgx.Tx) error {
		return work(ctx, unit.stores(transaction))
	})
}

func (unit *UnitOfWork) Direct() application.Stores { return unit.stores(unit.pool) }

func (unit *UnitOfWork) stores(database queryer) application.Stores {
	return application.Stores{
		Shows: showStore{database}, Tables: tableStore{database}, Guests: guestStore{database},
		SongRequests: songRequestStore{database}, Moderation: moderationStore{database},
		Announcer: outboxWriter{database, unit.identifiers, unit.clock},
	}
}

const (
	codeUniqueViolation     = "23505"
	codeForeignKeyViolation = "23503"
	codeInvalidText         = "22P02" // for example a path that is not a UUID
)

func hasCode(err error, codes ...string) bool {
	var databaseError *pgconn.PgError
	if !errors.As(err, &databaseError) {
		return false
	}
	for _, code := range codes {
		if databaseError.Code == code {
			return true
		}
	}
	return false
}

// orNotFound turns "no such row" and "this is not an identifier" into one
// answer: neither can ever name something that exists.
func orNotFound(err, notFound error) error {
	if errors.Is(err, pgx.ErrNoRows) || hasCode(err, codeInvalidText) {
		return notFound
	}
	return err
}
