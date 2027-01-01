package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type showStore struct{ connection database.Queryer }

func (store showStore) Insert(ctx context.Context, evening programme.Evening) error {
	timeline := evening.Timeline
	if _, err := store.connection.Exec(ctx,
		`INSERT INTO shows (id, title, mode, status, starts_at, revision, timeline) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		timeline.ShowID, timeline.Title, timeline.Mode, timeline.Status, timeline.StartsAt, timeline.Revision, contractmapping.Timeline(timeline),
	); err != nil {
		return err
	}
	for performanceID, performance := range evening.Requestable {
		if _, err := store.connection.Exec(ctx,
			`INSERT INTO show_requestable_performances (show_id, performance_id, duration_milliseconds, rights_note, performance) VALUES ($1, $2, $3, $4, $5)`,
			timeline.ShowID, performanceID, performance.Duration.Milliseconds(), performance.RightsNote, contractmapping.Performance(performance),
		); err != nil {
			return err
		}
	}
	if evening.Encore != nil {
		if err := store.insertEncore(ctx, timeline.ShowID, *evening.Encore); err != nil {
			return err
		}
	}
	if err := store.indexSongs(ctx, timeline); err != nil {
		return err
	}
	return store.recordEvent(ctx, timeline, application.EventImported)
}

func (store showStore) insertEncore(ctx context.Context, showID string, encore show.Encore) error {
	performance := encore.Performance
	_, err := store.connection.Exec(ctx,
		`INSERT INTO show_encores (show_id, performance_id, staging_mode, duration_milliseconds, rights_note, performance) VALUES ($1, $2, $3, $4, $5, $6)`,
		showID, encore.PerformanceID, encore.StagingMode, performance.Duration.Milliseconds(), performance.RightsNote, contractmapping.Performance(performance))
	return err
}

func (store showStore) FindEncore(ctx context.Context, showID string) (encore show.Encore, err error) {
	var (
		milliseconds int64
		rightsNote   string
		stored       contracts.Performance
	)
	err = store.connection.QueryRow(ctx,
		`SELECT performance_id::text, staging_mode, duration_milliseconds, rights_note, performance FROM show_encores WHERE show_id = $1`, showID).
		Scan(&encore.PerformanceID, &encore.StagingMode, &milliseconds, &rightsNote, &stored)
	if err != nil {
		return show.Encore{}, orNotFound(err, show.ErrNoEncore)
	}
	encore.Performance = contractmapping.ToPerformance(stored)
	encore.Performance.Duration, encore.Performance.RightsNote = time.Duration(milliseconds)*time.Millisecond, rightsNote
	return encore, nil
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
	if err := store.indexSongs(ctx, changed); err != nil {
		return err
	}
	if event == application.EventGuestSongs {
		return nil
	}
	return store.recordEvent(ctx, changed, event)
}

// indexSongs keeps the way back from a song to the shows that still play it, and
// the name of everything that was ever played.
func (store showStore) indexSongs(ctx context.Context, timeline show.Timeline) error {
	known := [3][]string{{}, {}, {}}
	if timeline.Status == show.StatusScheduled {
		for _, song := range timeline.KnownSongs() {
			for index, value := range []string{song.Key, song.Title, song.Artist} {
				known[index] = append(known[index], value)
			}
		}
	}
	_, err := store.connection.Exec(ctx,
		`WITH gone AS (DELETE FROM show_songs WHERE show_id = $1 AND song_key <> ALL ($2::text[]))
		 INSERT INTO show_songs (show_id, song_key, title, artist) SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[])
		 ON CONFLICT (show_id, song_key) DO UPDATE SET title = EXCLUDED.title, artist = EXCLUDED.artist
		 WHERE (show_songs.title, show_songs.artist) IS DISTINCT FROM (EXCLUDED.title, EXCLUDED.artist)`,
		timeline.ShowID, known[0], known[1], known[2])
	if err != nil {
		return err
	}
	columns := [4][]string{}
	for performanceID, performance := range timeline.Performances {
		for index, value := range []string{performanceID, performance.Source.SongKey(), performance.Title, performance.Artist} {
			columns[index] = append(columns[index], value)
		}
	}
	_, err = store.connection.Exec(ctx,
		`INSERT INTO performed_songs (show_id, performance_id, song_key, title, artist)
		 SELECT $1, * FROM unnest($2::uuid[], $3::text[], $4::text[], $5::text[])
		 ON CONFLICT (show_id, performance_id) DO UPDATE SET title = EXCLUDED.title, artist = EXCLUDED.artist
		 WHERE (performed_songs.title, performed_songs.artist) IS DISTINCT FROM (EXCLUDED.title, EXCLUDED.artist)`,
		timeline.ShowID, columns[0], columns[1], columns[2], columns[3])
	return err
}

func (store showStore) recordEvent(ctx context.Context, timeline show.Timeline, kind application.ShowEventKind) error {
	_, err := store.connection.Exec(ctx, `INSERT INTO show_events (show_id, revision, kind, timeline) VALUES ($1, $2, $3, $4)`,
		timeline.ShowID, timeline.Revision, kind, contractmapping.Timeline(timeline))
	return err
}

const maximumListedShows = 100

// ListScheduled finds its place again by the show the last page ended with, so
// pages neither repeat nor skip anything when the calendar changes in between.
func (store showStore) ListScheduled(ctx context.Context, afterShowID string) (application.ShowPage, error) {
	return store.RefreshScheduled(ctx, afterShowID, nil)
}

func (store showStore) RefreshScheduled(ctx context.Context, afterShowID string, known []show.Timeline) (page application.ShowPage, err error) {
	knownByID := make(map[string]show.Timeline, len(known))
	showIDs, revisions := make([]string, len(known)), make([]int64, len(known))
	for index, timeline := range known {
		knownByID[timeline.ShowID] = timeline
		showIDs[index], revisions[index] = timeline.ShowID, timeline.Revision
	}
	after, arguments := "", []any{maximumListedShows + 1, showIDs, revisions}
	if afterShowID != "" {
		after = `AND (starts_at, shows.id) > (SELECT starts_at, id FROM shows WHERE id = $4)`
		arguments = append(arguments, afterShowID)
	}
	rows, err := store.connection.Query(ctx,
		`SELECT shows.id::text, CASE WHEN known.id IS NULL THEN timeline END
		 FROM shows LEFT JOIN unnest($2::uuid[], $3::bigint[]) AS known (id, revision) ON known.id = shows.id AND known.revision = shows.revision
		 WHERE status = 'scheduled' `+after+` ORDER BY starts_at, shows.id LIMIT $1`, arguments...)
	if err != nil {
		return page, err
	}
	page.Shows, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (show.Timeline, error) {
		var showID string
		var changed *contracts.Timeline
		if err := row.Scan(&showID, &changed); err != nil {
			return show.Timeline{}, err
		}
		if changed == nil {
			return knownByID[showID], nil
		}
		return contractmapping.ToTimeline(*changed), nil
	})
	if page.HasMore = len(page.Shows) > maximumListedShows; page.HasMore {
		page.Shows = page.Shows[:maximumListedShows]
	}
	return page, err
}

func (store showStore) ListConducted(ctx context.Context, startingBefore, endedBefore time.Time) ([]application.ConductedShow, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT id::text, revision FROM shows WHERE status = 'scheduled' AND mode = 'once' AND starts_at < $1
		 UNION ALL
		 SELECT id::text, shows.revision FROM shows JOIN show_events ON show_events.show_id = shows.id AND show_events.revision = shows.revision
		 WHERE retired_at IS NULL AND status <> 'scheduled' AND show_events.created_at < $2`, startingBefore, endedBefore)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.ConductedShow])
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
