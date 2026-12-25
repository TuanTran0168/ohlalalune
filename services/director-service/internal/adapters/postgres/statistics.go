package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/venue"
)

// Statistics answers the questions of the staff. All numbers of one page come
// from one snapshot and one trip to the database, so they always add up.
type Statistics struct{ Pool *pgxpool.Pool }

const (
	maximumRankedSongs = 10
	maximumRankedShows = 50
	maximumShowChanges = 50
	// highlightLength is how long applause or a rain of flowers is looked at. A
	// single clap must not count as the greatest moment.
	highlightLength = 10 * time.Second
	chatterLength   = time.Minute
)

func (statistics Statistics) snapshot(ctx context.Context, batch *pgx.Batch) error {
	options := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	return pgx.BeginTxFunc(ctx, statistics.Pool, options, func(transaction pgx.Tx) error {
		return transaction.SendBatch(ctx, batch).Close()
	})
}

// gathered are the columns of an application.Gathering, summed up from hours.
const gathered = `coalesce(sum(audience_seconds), 0)::bigint AS audience_seconds, coalesce(max(largest_audience), 0) AS largest_audience,
	coalesce(sum(applause_seconds), 0) AS applause_seconds, coalesce(sum(flowers), 0)::int AS flowers, coalesce(sum(messages), 0)::int AS messages`

type gatheringColumns struct {
	audienceSeconds int64
	applauseSeconds float64
	application.Gathering
}

func (columns *gatheringColumns) targets() []any {
	return []any{&columns.audienceSeconds, &columns.LargestAudience, &columns.applauseSeconds, &columns.Flowers, &columns.Messages}
}

func (columns *gatheringColumns) gathering() application.Gathering {
	gathering := columns.Gathering
	gathering.Listened = time.Duration(columns.audienceSeconds) * time.Second
	gathering.Applause = seconds(columns.applauseSeconds)
	return gathering
}

func seconds(value float64) time.Duration { return time.Duration(value * float64(time.Second)) }

// collect asks one question of the batch. Before the gathering columns come the
// ones the row needs itself.
func collect[Row any](batch *pgx.Batch, rows *[]Row, scan func(pgx.CollectableRow) (Row, error), query string, arguments ...any) {
	batch.Queue(query, arguments...).Query(func(found pgx.Rows) (err error) {
		*rows, err = pgx.CollectRows(found, scan)
		return err
	})
}

func (statistics Statistics) ReadHouse(ctx context.Context, period, before application.Period) (application.HouseStatistics, error) {
	report := application.HouseStatistics{Period: period}
	batch := &pgx.Batch{}
	var totals []application.HouseTotals
	collect(batch, &totals, scanHouseTotals,
		`SELECT hours.*, evenings, guests, returning_guests, sold, points, vnd
		 FROM (VALUES (1, $1::timestamptz, $2::timestamptz), (2, $3, $4)) AS period (position, since, until),
		 LATERAL (SELECT `+gathered+` FROM show_hours WHERE hour >= since AND hour < until) AS hours,
		 LATERAL (SELECT count(*)::int AS evenings FROM shows WHERE mode = 'once' AND status = 'finished' AND starts_at >= since AND starts_at < until) AS performed,
		 LATERAL (
		     SELECT count(*)::int AS guests, (count(*) FILTER (WHERE evenings_heard > 1))::int AS returning_guests FROM (
		         SELECT count(DISTINCT show_id) AS evenings_heard FROM shows JOIN attendances ON show_id = shows.id
		         WHERE mode = 'once' AND starts_at >= since AND starts_at < until GROUP BY guest_id
		     ) AS guest
		 ) AS audience,
		 LATERAL (
		     SELECT count(*)::int AS sold, coalesce(sum(price_points) FILTER (WHERE method = 'points'), 0)::bigint AS points,
		         coalesce(sum(price_vnd) FILTER (WHERE method = 'card'), 0)::bigint AS vnd
		     FROM ticket_orders WHERE status = 'issued' AND created_at >= since AND created_at < until
		 ) AS tickets ORDER BY position`, period.Since, period.Until, before.Since, before.Until)
	collect(batch, &report.Days, scanDay,
		`WITH heard AS (SELECT date_trunc('day', hour, $3) AS day, `+gathered+` FROM show_hours WHERE hour >= $1 AND hour < $2 GROUP BY 1)
		 SELECT day, coalesce(audience_seconds, 0), coalesce(largest_audience, 0), coalesce(applause_seconds, 0), coalesce(flowers, 0), coalesce(messages, 0)
		 FROM generate_series($1::timestamptz, $2, interval '1 day') AS day LEFT JOIN heard USING (day) ORDER BY day`, period.Since, period.Until, venue.Clock.String())
	collect(batch, &report.Hours, scanHour,
		`WITH heard AS (SELECT hour, sum(audience_seconds) AS audience_seconds FROM show_hours WHERE hour >= $1 AND hour < $2 GROUP BY hour)
		 SELECT extract(dow FROM hour AT TIME ZONE $3)::int, extract(hour FROM hour AT TIME ZONE $3)::int, (avg(coalesce(audience_seconds, 0)) / 3600)::float8
		 FROM generate_series($1::timestamptz, $2, interval '1 hour') AS slot (hour) LEFT JOIN heard USING (hour)
		 GROUP BY 1, 2 ORDER BY 1, 2`, period.Since, period.Until, venue.Clock.String())
	collect(batch, &report.Songs, scanSong,
		`WITH heard AS (SELECT show_id, performance_id, max(hour) AS last_heard, `+gathered+` FROM show_hours WHERE hour >= $1 AND hour < $2 GROUP BY show_id, performance_id)
		 SELECT song_key, (array_agg(title ORDER BY last_heard DESC))[1], (array_agg(artist ORDER BY last_heard DESC))[1], count(DISTINCT show_id)::int,
		     (SELECT count(*)::int FROM favourite_songs WHERE favourite_songs.song_key = performed_songs.song_key), `+gathered+`
		 FROM heard JOIN performed_songs USING (show_id, performance_id)
		 GROUP BY song_key HAVING sum(audience_seconds) > 0 ORDER BY sum(audience_seconds) DESC, song_key LIMIT $3`, period.Since, period.Until, maximumRankedSongs)
	// Rooms that never close come first: they began long before the period.
	collect(batch, &report.Shows, scanShow,
		`WITH heard AS (SELECT show_id, `+gathered+` FROM show_hours WHERE hour >= $1 AND hour < $2 GROUP BY show_id)
		 SELECT id::text, title, mode, status, starts_at, timeline->'sceneryKeys'->>0,
		     (SELECT count(DISTINCT guest_id)::int FROM attendances WHERE show_id = shows.id),
		     (SELECT count(*)::int FROM ticket_orders WHERE show_id = shows.id AND status = 'issued'),
		     coalesce(audience_seconds, 0), coalesce(largest_audience, 0), coalesce(applause_seconds, 0), coalesce(flowers, 0), coalesce(messages, 0)
		 FROM shows LEFT JOIN heard ON heard.show_id = shows.id
		 WHERE heard.show_id IS NOT NULL OR (mode = 'once' AND status <> 'cancelled' AND starts_at >= $1 AND starts_at < $2)
		 ORDER BY mode = 'loop' DESC, starts_at DESC, id LIMIT $3`, period.Since, period.Until, maximumRankedShows)
	if err := statistics.snapshot(ctx, batch); err != nil {
		return application.HouseStatistics{}, err
	}
	report.Now, report.Before = totals[0], totals[1]
	return report, nil
}

func (statistics Statistics) ReadShow(ctx context.Context, timeline show.Timeline, period application.Period, step time.Duration) (application.ShowReport, error) {
	report := application.ShowReport{Timeline: timeline, Period: period, Step: step}
	batch := &pgx.Batch{}
	window := []any{timeline.ShowID, period.Since, period.Until}
	with := func(more ...any) []any { return append(append([]any{}, window...), more...) }
	counted, momentLength := application.AudienceCountedEvery.Seconds(), application.MomentLength.Seconds()

	var totals []application.ShowStatistics
	collect(batch, &totals, scanShow,
		`SELECT id::text, title, mode, status, starts_at, timeline->'sceneryKeys'->>0,
		     (SELECT count(DISTINCT guest_id)::int FROM attendances WHERE show_id = shows.id),
		     (SELECT count(*)::int FROM ticket_orders WHERE show_id = shows.id AND status = 'issued'),
		     audience_seconds, largest_audience, applause_seconds, flowers, messages
		 FROM shows,
		 LATERAL (
		     SELECT (coalesce(sum(audience) FILTER (WHERE extract(epoch FROM at)::bigint % $4::bigint = 0), 0) * $4::bigint)::bigint AS audience_seconds,
		         coalesce(max(audience), 0) AS largest_audience, coalesce(sum(applause), 0) * $5::float8 AS applause_seconds, coalesce(sum(flowers), 0)::int AS flowers
		     FROM show_moments WHERE show_id = shows.id AND at >= $2 AND at < $3
		 ) AS felt,
		 LATERAL (SELECT coalesce(sum(messages), 0)::int AS messages FROM show_messages WHERE show_id = shows.id AND at >= $2 AND at < $3) AS said
		 WHERE id = $1`, with(int64(counted), momentLength)...)
	// A step without anybody is an empty room, not a missing answer.
	collect(batch, &report.Curve, scanCurvePoint,
		`WITH felt AS (
		     SELECT date_bin($4::interval, at, $2) AS step, avg(audience)::float8 AS audience, sum(applause) * $5::float8 AS applause_seconds
		     FROM show_moments WHERE show_id = $1 AND at >= $2 AND at < $3 GROUP BY 1
		 ), said AS (
		     SELECT date_bin($4::interval, at, $2) AS step, sum(messages)::int AS messages FROM show_messages WHERE show_id = $1 AND at >= $2 AND at < $3 GROUP BY 1
		 )
		 SELECT step, coalesce(audience, 0), least(coalesce(applause_seconds, 0) / extract(epoch FROM $4::interval)::float8, 1), coalesce(messages, 0)
		 FROM generate_series($2::timestamptz, $3, $4::interval) AS step LEFT JOIN felt USING (step) LEFT JOIN said USING (step)
		 WHERE step < $3 ORDER BY step`, with(step, momentLength)...)
	// The songs of an evening come in their order, those of a room by how long
	// they were listened to.
	collect(batch, &report.Songs, scanPlayedSong,
		`WITH felt AS (
		     SELECT performance_id, (coalesce(sum(audience) FILTER (WHERE extract(epoch FROM at)::bigint % $4::bigint = 0), 0) * $4::bigint)::bigint AS audience_seconds,
		         max(audience) AS largest_audience, sum(applause) * $5::float8 AS applause_seconds, sum(flowers)::int AS flowers
		     FROM show_moments WHERE show_id = $1 AND at >= $2 AND at < $3 GROUP BY performance_id
		 ), heard AS (
		     SELECT performance_id, count(DISTINCT guest_id)::int AS guests FROM attendances WHERE show_id = $1 GROUP BY performance_id
		 ), planned AS (
		     SELECT (segment->>'performanceId')::uuid AS performance_id, min(starts_at + (segment->>'offsetMilliseconds')::bigint * interval '1 millisecond') AS starts_at
		     FROM shows, jsonb_array_elements(timeline->'segments') AS segment WHERE id = $1 AND mode = 'once' AND segment->>'performanceId' <> '' GROUP BY 1
		 )
		 SELECT performance_id::text, title, artist, starts_at, coalesce(guests, 0),
		     coalesce(audience_seconds, 0), coalesce(largest_audience, 0), coalesce(applause_seconds, 0), coalesce(flowers, 0), 0
		 FROM performed_songs LEFT JOIN felt USING (performance_id) LEFT JOIN heard USING (performance_id) LEFT JOIN planned USING (performance_id)
		 WHERE show_id = $1 AND (starts_at IS NOT NULL OR audience_seconds > 0)
		 ORDER BY starts_at NULLS LAST, audience_seconds DESC NULLS LAST, performance_id`, with(int64(counted), momentLength)...)
	collect(batch, &report.Highlights, scanHighlight,
		`WITH felt AS (
		     SELECT at, performance_id, audience,
		         sum(applause) OVER following * $4::float8 / extract(epoch FROM $5::interval)::float8 AS applause, sum(flowers) OVER following AS flowers
		     FROM show_moments WHERE show_id = $1 AND at >= $2 AND at < $3
		     WINDOW following AS (ORDER BY at RANGE BETWEEN CURRENT ROW AND $5::interval - interval '1 millisecond' FOLLOWING)
		 ), said AS (
		     SELECT at, sum(messages) OVER (ORDER BY at RANGE BETWEEN CURRENT ROW AND $6::interval - interval '1 millisecond' FOLLOWING) AS messages
		     FROM show_messages WHERE show_id = $1 AND at >= $2 AND at < $3
		 ), highlight AS (
		     (SELECT 1 AS position, 'fullest' AS kind, at, audience::float8 AS value, performance_id FROM felt WHERE audience > 0 ORDER BY audience DESC, at LIMIT 1)
		     UNION ALL (SELECT 2, 'loudest', at, least(applause, 1), performance_id FROM felt WHERE applause > 0 ORDER BY applause DESC, at LIMIT 1)
		     UNION ALL (SELECT 3, 'most_flowers', at, flowers::float8, performance_id FROM felt WHERE flowers > 0 ORDER BY flowers DESC, at LIMIT 1)
		     UNION ALL (SELECT 4, 'chattiest', at, messages::float8, (SELECT performance_id FROM felt WHERE felt.at >= said.at ORDER BY felt.at LIMIT 1) FROM said ORDER BY messages DESC, at LIMIT 1)
		 )
		 SELECT kind, at, value, coalesce(title, '') FROM highlight LEFT JOIN performed_songs ON show_id = $1 AND performed_songs.performance_id = highlight.performance_id
		 ORDER BY position`, with(momentLength, highlightLength, chatterLength)...)
	collect(batch, &report.Requests, pgx.RowToStructByPos[application.RequestedSong],
		`SELECT performance->>'title', count(*)::int FROM song_requests JOIN show_requestable_performances USING (show_id, performance_id)
		 WHERE show_id = $1 GROUP BY performance_id, performance->>'title' ORDER BY count(*) DESC, 1`, timeline.ShowID)
	collect(batch, &report.Changes, pgx.RowToStructByPos[application.ShowChange],
		`SELECT kind, created_at FROM show_events WHERE show_id = $1 AND kind <> $2 ORDER BY revision DESC LIMIT $3`,
		timeline.ShowID, string(application.EventImported), maximumShowChanges)
	if err := statistics.snapshot(ctx, batch); err != nil {
		return application.ShowReport{}, err
	}
	if len(totals) == 0 {
		return application.ShowReport{}, application.ErrShowNotFound
	}
	report.Totals = totals[0]
	return report, nil
}

func scanHouseTotals(row pgx.CollectableRow) (totals application.HouseTotals, err error) {
	var columns gatheringColumns
	err = row.Scan(append(columns.targets(), &totals.Evenings, &totals.Guests, &totals.ReturningGuests, &totals.TicketsSold, &totals.Points, &totals.VND)...)
	totals.Gathering = columns.gathering()
	return totals, err
}

func scanDay(row pgx.CollectableRow) (day application.DayStatistics, err error) {
	var columns gatheringColumns
	err = row.Scan(append([]any{&day.Day}, columns.targets()...)...)
	day.Gathering = columns.gathering()
	return day, err
}

func scanHour(row pgx.CollectableRow) (hour application.HourStatistics, err error) {
	var weekday int
	err = row.Scan(&weekday, &hour.Hour, &hour.AverageAudience)
	hour.Weekday = time.Weekday(weekday)
	return hour, err
}

func scanSong(row pgx.CollectableRow) (song application.SongStatistics, err error) {
	var columns gatheringColumns
	err = row.Scan(append([]any{&song.SongKey, &song.Title, &song.Artist, &song.Shows, &song.LikedBy}, columns.targets()...)...)
	song.Gathering = columns.gathering()
	return song, err
}

func scanShow(row pgx.CollectableRow) (item application.ShowStatistics, err error) {
	var columns gatheringColumns
	err = row.Scan(append([]any{&item.ShowID, &item.Title, &item.Mode, &item.Status, &item.StartsAt, &item.SceneryKey, &item.Guests, &item.TicketsSold}, columns.targets()...)...)
	item.Gathering = columns.gathering()
	return item, err
}

func scanCurvePoint(row pgx.CollectableRow) (application.CurvePoint, error) {
	return pgx.RowToStructByPos[application.CurvePoint](row)
}

func scanPlayedSong(row pgx.CollectableRow) (song application.PlayedSong, err error) {
	var (
		columns  gatheringColumns
		startsAt *time.Time
	)
	err = row.Scan(append([]any{&song.PerformanceID, &song.Title, &song.Artist, &startsAt, &song.Guests}, columns.targets()...)...)
	if startsAt != nil {
		song.StartsAt = *startsAt
	}
	song.Gathering = columns.gathering()
	return song, err
}

func scanHighlight(row pgx.CollectableRow) (application.Highlight, error) {
	return pgx.RowToStructByPos[application.Highlight](row)
}
