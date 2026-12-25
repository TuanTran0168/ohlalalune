package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/season"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type seasonStore struct{ connection database.Queryer }

func (store seasonStore) ReadSwitches(ctx context.Context) (season.Switches, error) {
	rows, err := store.connection.Query(ctx, `SELECT season_key, is_on FROM season_switches`)
	if err != nil {
		return nil, err
	}
	switches, key, isOn := season.Switches{}, season.Key(""), false
	_, err = pgx.ForEachRow(rows, []any{&key, &isOn}, func() error {
		switches[key] = isOn
		return nil
	})
	return switches, err
}

func (store seasonStore) PutSwitch(ctx context.Context, key season.Key, isOn bool, now time.Time) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO season_switches (season_key, is_on, changed_at) VALUES ($1, $2, $3)
		 ON CONFLICT (season_key) DO UPDATE SET is_on = EXCLUDED.is_on, changed_at = EXCLUDED.changed_at`,
		string(key), isOn, now)
	return err
}
