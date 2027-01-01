package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/theme"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type themeStore struct{ connection database.Queryer }

func (store themeStore) ReadChanges(ctx context.Context, since time.Time) (theme.Changes, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT coalesce(show_id::text, ''), coalesce(theme_key, ''), starts_at FROM (
		     SELECT * FROM theme_changes WHERE starts_at > $1
		     UNION ALL
		     (SELECT DISTINCT ON (show_id) * FROM theme_changes WHERE starts_at <= $1 ORDER BY show_id, starts_at DESC, id DESC)
		 ) AS known ORDER BY starts_at, id`, since)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (theme.Change, error) {
		var change theme.Change
		err := row.Scan(&change.ShowID, &change.Key, &change.StartsAt)
		return change, err
	})
}

func (store themeStore) InsertChange(ctx context.Context, change theme.Change, staffID string) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO theme_changes (show_id, theme_key, starts_at, changed_by)
		 VALUES (nullif($1, '')::uuid, nullif($2, ''), $3, $4)`,
		change.ShowID, string(change.Key), change.StartsAt, staffID)
	if database.HasCode(err, database.CodeForeignKeyViolation, database.CodeInvalidText) {
		return application.ErrShowNotFound
	}
	return err
}

func (store themeStore) ReadSwitches(ctx context.Context) (theme.Switches, error) {
	rows, err := store.connection.Query(ctx, `SELECT theme_key, is_on FROM theme_switches`)
	if err != nil {
		return nil, err
	}
	switches, key, isOn := theme.Switches{}, theme.Key(""), false
	_, err = pgx.ForEachRow(rows, []any{&key, &isOn}, func() error {
		switches[key] = isOn
		return nil
	})
	return switches, err
}

func (store themeStore) PutSwitch(ctx context.Context, key theme.Key, isOn bool, now time.Time) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO theme_switches (theme_key, is_on, changed_at) VALUES ($1, $2, $3)
		 ON CONFLICT (theme_key) DO UPDATE SET is_on = EXCLUDED.is_on, changed_at = EXCLUDED.changed_at`,
		string(key), isOn, now)
	return err
}
