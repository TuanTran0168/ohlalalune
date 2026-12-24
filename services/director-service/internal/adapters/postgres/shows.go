package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type showStore struct{ connection database.Queryer }

func (store showStore) Insert(ctx context.Context, timeline show.Timeline, requestable map[string]show.Performance) error {
	if _, err := store.connection.Exec(ctx,
		`INSERT INTO shows (id, title, mode, status, starts_at, revision, timeline) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		timeline.ShowID, timeline.Title, timeline.Mode, timeline.Status, timeline.StartsAt, timeline.Revision, contractmapping.Timeline(timeline),
	); err != nil {
		return err
	}
	for performanceID, performance := range requestable {
		if _, err := store.connection.Exec(ctx,
			`INSERT INTO show_requestable_performances (show_id, performance_id, duration_milliseconds, rights_note, performance) VALUES ($1, $2, $3, $4, $5)`,
			timeline.ShowID, performanceID, performance.Duration.Milliseconds(), performance.RightsNote, contractmapping.Performance(performance),
		); err != nil {
			return err
		}
	}
	return store.recordEvent(ctx, timeline, application.EventImported)
}

func (store showStore) Find(ctx context.Context, showID string) (show.Timeline, error) {
	var stored contracts.Timeline
	err := store.connection.QueryRow(ctx, `SELECT timeline FROM shows WHERE id = $1`, showID).Scan(&stored)
	if err != nil {
		return show.Timeline{}, orNotFound(err, application.ErrShowNotFound)
	}
	return contractmapping.ToTimeline(stored), nil
}

func (store showStore) Save(ctx context.Context, changed show.Timeline, event application.ShowEventKind) error {
	result, err := store.connection.Exec(ctx,
		`UPDATE shows SET revision = $3, status = $4, timeline = $5 WHERE id = $1 AND revision = $2`,
		changed.ShowID, changed.Revision-1, changed.Revision, changed.Status, contractmapping.Timeline(changed))
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return application.ErrRevisionConflict
	}
	return store.recordEvent(ctx, changed, event)
}

func (store showStore) recordEvent(ctx context.Context, timeline show.Timeline, kind application.ShowEventKind) error {
	_, err := store.connection.Exec(ctx, `INSERT INTO show_events (show_id, revision, kind, timeline) VALUES ($1, $2, $3, $4)`,
		timeline.ShowID, timeline.Revision, kind, contractmapping.Timeline(timeline))
	return err
}

const maximumListedShows = 100

func (store showStore) ListScheduled(ctx context.Context) ([]show.Timeline, error) {
	rows, err := store.connection.Query(ctx, `SELECT timeline FROM shows WHERE status = 'scheduled' ORDER BY starts_at LIMIT $1`, maximumListedShows)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (show.Timeline, error) {
		var stored contracts.Timeline
		err := row.Scan(&stored)
		return contractmapping.ToTimeline(stored), err
	})
}

func (store showStore) ListConducted(ctx context.Context, startingBefore, closedBefore time.Time) ([]string, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT id::text FROM shows WHERE retired_at IS NULL AND mode = 'once' AND starts_at < $1
		 UNION ALL
		 SELECT id::text FROM shows JOIN show_events ON show_events.show_id = shows.id AND show_events.revision = shows.revision
		 WHERE retired_at IS NULL AND mode = 'loop' AND status = 'cancelled' AND show_events.created_at < $2`, startingBefore, closedBefore)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func (store showStore) ListRequestable(ctx context.Context, showID string) ([]application.RequestableSong, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT performance_id::text, duration_milliseconds, rights_note, performance FROM show_requestable_performances WHERE show_id = $1 ORDER BY performance->>'title'`, showID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (application.RequestableSong, error) {
		var (
			song         application.RequestableSong
			milliseconds int64
			rightsNote   string
			stored       contracts.Performance
		)
		if err := row.Scan(&song.PerformanceID, &milliseconds, &rightsNote, &stored); err != nil {
			return song, err
		}
		song.Performance = contractmapping.ToPerformance(stored)
		song.Performance.Duration, song.Performance.RightsNote = time.Duration(milliseconds)*time.Millisecond, rightsNote
		return song, nil
	})
}

func (store showStore) MarkRetired(ctx context.Context, showID string) error {
	_, err := store.connection.Exec(ctx, `UPDATE shows SET retired_at = now() WHERE id = $1`, showID)
	return err
}

func (store showStore) Count(ctx context.Context) (count int, err error) {
	err = store.connection.QueryRow(ctx, `SELECT count(*) FROM shows`).Scan(&count)
	return count, err
}
