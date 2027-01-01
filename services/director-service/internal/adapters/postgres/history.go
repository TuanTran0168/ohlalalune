package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

// History keeps what guests have heard.
type History struct {
	Pool *pgxpool.Pool
	// KeepsDiaries is false in a house that only wants ticket stubs.
	KeepsDiaries bool
}

// heardByGuests joins the guests and shows that still exist, so one forgotten
// guest cannot make a whole batch fail.
const heardByGuests = `unnest($1::uuid[], $2::uuid[], $3::text[], $4::uuid[], $5::timestamptz[]) AS heard (show_id, guest_id, segment_id, performance_id, heard_at)
	JOIN shows ON shows.id = heard.show_id JOIN guests ON guests.id = heard.guest_id`

const recordForStubs = `INSERT INTO attendances (show_id, guest_id, segment_id, performance_id)
	SELECT heard.show_id, heard.guest_id, heard.segment_id, heard.performance_id FROM ` + heardByGuests + `
	WHERE shows.mode = 'once' ON CONFLICT DO NOTHING`

// A message may arrive twice, so only what is newer than the last time counts.
// The order of the rows keeps two Directors from waiting for each other.
const recordForDiaries = `INSERT INTO heard_songs AS known (guest_id, song_key, title, artist, show_title, heard_at, times)
	SELECT DISTINCT ON (guest_id, song_key) guest_id, song_key, song.title, song.artist, shows.title, heard.heard_at,
	    count(*) OVER (PARTITION BY guest_id, song_key)
	FROM ` + heardByGuests + `
	JOIN performed_songs AS song USING (show_id, performance_id)
	LEFT JOIN heard_songs AS before USING (guest_id, song_key)
	WHERE guests.keeps_diary AND (before.heard_at IS NULL OR heard.heard_at > before.heard_at)
	ORDER BY guest_id, song_key, heard.heard_at DESC
	ON CONFLICT (guest_id, song_key) DO UPDATE SET title = EXCLUDED.title, artist = EXCLUDED.artist,
	    show_title = EXCLUDED.show_title, heard_at = EXCLUDED.heard_at, times = known.times + EXCLUDED.times
	WHERE known.heard_at < EXCLUDED.heard_at`

func (history History) Record(ctx context.Context, attendances []application.Attendance) error {
	columns, heardAt := [4][]string{}, make([]time.Time, len(attendances))
	for position, attendance := range attendances {
		for index, value := range []string{attendance.ShowID, attendance.GuestID, attendance.SegmentID, attendance.PerformanceID} {
			columns[index] = append(columns[index], value)
		}
		heardAt[position] = attendance.HeardAt
	}
	// A batch is one transaction.
	batch := &pgx.Batch{}
	batch.Queue(recordForStubs, columns[0], columns[1], columns[2], columns[3], heardAt)
	if history.KeepsDiaries {
		batch.Queue(recordForDiaries, columns[0], columns[1], columns[2], columns[3], heardAt)
	}
	return history.Pool.SendBatch(ctx, batch).Close()
}

func (history History) HasAttended(ctx context.Context, showID, guestID string) (hasAttended bool, err error) {
	err = history.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT FROM attendances WHERE show_id = $1 AND guest_id = $2)`, showID, guestID).Scan(&hasAttended)
	return hasAttended, err
}

const maximumTicketStubs = 100

func (history History) ListFor(ctx context.Context, guestID string) ([]application.TicketStub, error) {
	rows, err := history.Pool.Query(ctx,
		`SELECT shows.id::text, shows.title, shows.starts_at, timeline->'sceneryKeys'->>0,
		        timeline->'scenes'->(timeline->'sceneryKeys'->>0)->>'accentColor',
		        coalesce(table_number, 0), coalesce(chair_number, 0), shows.status = 'finished',
		        array_agg(coalesce(timeline->'performances'->(performance_id::text)->>'title', '') ORDER BY segment.position),
		        array_agg(coalesce(timeline->'performances'->(performance_id::text)->>'artist', '') ORDER BY segment.position)
		 FROM attendances
		 JOIN shows ON shows.id = attendances.show_id AND shows.mode = 'once' AND shows.status <> 'scheduled'
		 JOIN LATERAL jsonb_array_elements(timeline->'segments') WITH ORDINALITY AS segment (body, position) ON segment.body->>'id' = segment_id
		 LEFT JOIN seat_assignments ON seat_assignments.show_id = shows.id AND seat_assignments.guest_id = attendances.guest_id
		 LEFT JOIN show_tables ON show_tables.id = seat_assignments.table_id
		 WHERE attendances.guest_id = $1
		 GROUP BY shows.id, table_number, chair_number ORDER BY shows.starts_at DESC LIMIT $2`, guestID, maximumTicketStubs)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (application.TicketStub, error) {
		var (
			stub            application.TicketStub
			titles, artists []string
		)
		err := row.Scan(&stub.ShowID, &stub.ShowTitle, &stub.StartsAt, &stub.SceneryKey, &stub.AccentColor, &stub.TableNumber, &stub.ChairNumber, &stub.IsRemembered, &titles, &artists)
		for index := range titles {
			stub.Songs = append(stub.Songs, application.HeardSong{Title: titles[index], Artist: artists[index]})
		}
		return stub, err
	})
}

// Operations holds the few totals the backstage page shows.
type Operations struct {
	Shows           []application.BackstageShow
	OutboxBacklog   int64
	OldestUnsentAge time.Duration
	Latency         time.Duration
}

func ReadOperations(ctx context.Context, pool *pgxpool.Pool) (Operations, error) {
	var operations Operations
	startedAt := time.Now()
	err := pool.QueryRow(ctx,
		`SELECT count(*), coalesce(extract(epoch FROM now() - min(created_at)), 0)::float8 * interval '1 second' FROM outbox_messages WHERE published_at IS NULL`).
		Scan(&operations.OutboxBacklog, &operations.OldestUnsentAge)
	operations.Latency = time.Since(startedAt)
	if err != nil {
		return operations, err
	}
	rows, err := pool.Query(ctx,
		`SELECT id::text, title, revision, coalesce(holder_id, '') FROM shows
		 LEFT JOIN show_leases ON show_leases.show_id = shows.id AND expires_at > now()
		 WHERE status = 'scheduled' ORDER BY starts_at LIMIT $1`, maximumListedShows)
	if err != nil {
		return operations, err
	}
	operations.Shows, err = pgx.CollectRows(rows, pgx.RowToStructByPos[application.BackstageShow])
	return operations, err
}
