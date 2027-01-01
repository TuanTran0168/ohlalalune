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
