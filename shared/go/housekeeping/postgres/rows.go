// Package postgres cleans tables of PostgreSQL. It knows no table by itself.
package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
)

// rowsAtOnce keeps every statement short: nobody waits long for a lock, and no
// statement runs into the time limit of the connection.
const rowsAtOnce = 5_000

// Kinds are the two ways of making a table smaller.
func Kinds(pool *pgxpool.Pool) housekeeping.Kinds {
	return housekeeping.Kinds{
		"postgres.delete_rows": func(rule housekeeping.Rule) (housekeeping.Work, error) {
			var options rowOptions
			if err := errors.Join(rule.Options(&options), options.check(rule)); err != nil {
				return nil, err
			}
			table := identifier(options.Table)
			return repeat(pool, options.Table, "DELETE FROM "+table+" WHERE "+options.chosen()), nil
		},
		"postgres.clear_columns": func(rule housekeeping.Rule) (housekeeping.Work, error) {
			var options columnOptions
			if err := errors.Join(rule.Options(&options), options.check(rule)); err != nil {
				return nil, err
			}
			if len(options.Columns) == 0 {
				return nil, errors.New("`columns` is missing")
			}
			emptied, filled := make([]string, len(options.Columns)), make([]string, len(options.Columns))
			for index, column := range options.Columns {
				emptied[index], filled[index] = identifier(column)+" = NULL", identifier(column)+" IS NOT NULL"
			}
			table := identifier(options.Table)
			return repeat(pool, options.Table, "UPDATE "+table+" SET "+strings.Join(emptied, ", ")+
				" WHERE "+options.chosen("("+strings.Join(filled, " OR ")+")")), nil
		},
	}
}

type rowOptions struct {
	Table string `yaml:"table"`
	// By is the column with the time a row is as old as.
	By string `yaml:"by"`
	// Where is a condition in SQL, in which $1 is the moment before which things
	// are old. It comes from the operator's own file, like a migration.
	Where string `yaml:"where"`
}

type columnOptions struct {
	rowOptions `yaml:",inline"`
	Columns    []string `yaml:"columns"`
}

func (options rowOptions) check(rule housekeeping.Rule) error {
	problems := []error{rule.NeedsAge()}
	if options.Table == "" {
		problems = append(problems, errors.New("`table` is missing"))
	}
	if options.By == "" {
		problems = append(problems, errors.New("`by` is missing"))
	}
	return errors.Join(problems...)
}

// chosen leaves rows alone that somebody else is working on, another instance of
// this worker included.
func (options rowOptions) chosen(more ...string) string {
	conditions := append([]string{identifier(options.By) + " < $1"}, more...)
	if options.Where != "" {
		conditions = append(conditions, "("+options.Where+")")
	}
	return fmt.Sprintf("ctid = ANY (ARRAY(SELECT ctid FROM %s WHERE %s LIMIT %d FOR UPDATE SKIP LOCKED))",
		identifier(options.Table), strings.Join(conditions, " AND "), rowsAtOnce)
}

func identifier(name string) string { return pgx.Identifier(strings.Split(name, ".")).Sanitize() }

func repeat(pool *pgxpool.Pool, table, statement string) housekeeping.Work {
	return func(ctx context.Context, before time.Time) (changed int64, err error) {
		if err := isOrdinary(ctx, pool, table); err != nil {
			return 0, err
		}
		for {
			result, err := pool.Exec(ctx, statement, before)
			changed += result.RowsAffected()
			if err != nil || result.RowsAffected() < rowsAtOnce {
				return changed, err
			}
		}
	}
}

// isOrdinary refuses a table of several partitions: there a ctid may belong to more
// than one row, and the wrong one would go as well.
func isOrdinary(ctx context.Context, pool *pgxpool.Pool, table string) error {
	var isOrdinary bool
	err := pool.QueryRow(ctx, `SELECT relkind = 'r' AND NOT relhassubclass FROM pg_class WHERE oid = $1::text::regclass`, identifier(table)).Scan(&isOrdinary)
	if err == nil && !isOrdinary {
		err = fmt.Errorf("%s is not one ordinary table", table)
	}
	return err
}
