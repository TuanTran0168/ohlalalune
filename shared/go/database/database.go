// Package database opens PostgreSQL the way every service here does: no
// statement can run, or wait, forever.
package database

import (
	"context"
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
)

const (
	statementTimeout = 5 * time.Second
	lockTimeout      = 2 * time.Second
	connectTimeout   = 5 * time.Second
	// A connection that rests longer is asked whether it still lives before it is used.
	// By default that is one second, and then services that look for work every second
	// or two ask with nearly every statement: twice the way to a database far away.
	restBeforePing = 30 * time.Second
)

func Connect(ctx context.Context, address, applicationName string, maximumConnections int) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(address)
	if err != nil {
		return nil, fmt.Errorf("database address: %w", err)
	}
	config.MaxConns = int32(maximumConnections)
	config.ConnConfig.ConnectTimeout = connectTimeout
	config.ShouldPing = func(_ context.Context, connection pgxpool.ShouldPingParams) bool {
		return connection.IdleDuration > restBeforePing
	}
	parameters := config.ConnConfig.RuntimeParams
	parameters["application_name"] = applicationName
	parameters["statement_timeout"] = fmt.Sprint(statementTimeout.Milliseconds())
	parameters["lock_timeout"] = fmt.Sprint(lockTimeout.Milliseconds())
	parameters["idle_in_transaction_session_timeout"] = fmt.Sprint(statementTimeout.Milliseconds())
	return pgxpool.NewWithConfig(ctx, config)
}

// Migrate brings the schema up to date. Several instances may call it at once.
func Migrate(ctx context.Context, pool *pgxpool.Pool, migrations fs.FS) error {
	database := stdlib.OpenDBFromPool(pool)
	defer func() { _ = database.Close() }()
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return err
	}
	provider, err := goose.NewProvider(goose.DialectPostgres, database, migrations, goose.WithSessionLocker(locker), goose.WithDisableGlobalRegistry(true))
	if err != nil {
		return err
	}
	_, err = provider.Up(ctx)
	return err
}

// Queryer is a pool or a transaction.
type Queryer interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, arguments ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, arguments ...any) pgx.Row
}

const (
	CodeUniqueViolation     = "23505"
	CodeForeignKeyViolation = "23503"
	CodeCheckViolation      = "23514"
	CodeInvalidText         = "22P02" // for example a path that is not a UUID
)

func HasCode(err error, codes ...string) bool {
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
