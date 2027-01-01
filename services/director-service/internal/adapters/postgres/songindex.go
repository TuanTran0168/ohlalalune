package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type songIndex struct{ connection database.Queryer }

func (index songIndex) Search(ctx context.Context, words string, limit int) ([]application.FoundSong, error) {
	// Marks are spaces by now, so nothing a guest types means anything to LIKE.
	rows, err := index.connection.Query(ctx,
		`WITH asked AS MATERIALIZED (SELECT plain_words($1) AS words)
		 SELECT song_key, show_id::text, show_songs.title, show_songs.artist, show_songs.words LIKE ' ' || asked.words || '%' AS begins
		 FROM asked, show_songs JOIN shows ON shows.id = show_id
		 WHERE asked.words <> '' AND status = 'scheduled'
		   AND show_songs.words LIKE ALL (SELECT '% ' || word || '%' FROM string_to_table(asked.words, ' ') AS word)
		   AND NOT EXISTS (SELECT FROM ticket_sales WHERE ticket_sales.show_id = shows.id)
		 ORDER BY begins DESC, title, artist, mode, starts_at, show_id LIMIT $2`, words, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.FoundSong])
}

// An evening that has just ended may still be listed for a few seconds, so the
// one after it is asked for as well.
const eveningsPerSong = 2

func (index songIndex) ListWhereabouts(ctx context.Context, songKeys []string) ([]application.Whereabouts, error) {
	rows, err := index.connection.Query(ctx,
		`SELECT song_key, show_id::text FROM (
		     SELECT song_key, show_id, mode, row_number() OVER (PARTITION BY song_key, mode ORDER BY starts_at, show_id) AS position
		     FROM show_songs JOIN shows ON shows.id = show_id
		     WHERE song_key = ANY($1) AND status = 'scheduled'
		 ) AS places WHERE mode = 'loop' OR position <= $2`, songKeys, eveningsPerSong)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.Whereabouts])
}
