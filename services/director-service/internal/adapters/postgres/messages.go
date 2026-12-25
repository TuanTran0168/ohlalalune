package postgres

import (
	"context"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

// Messages counts the chat. Nothing of a message is kept to recognise it by, so
// it remembers how far each partition was counted, together with the count.
type Messages struct{ Pool *pgxpool.Pool }

// Count may be told the same messages again. The messages are in the order of
// their partition.
func (messages Messages) Count(ctx context.Context, topic string, partition int32, batch []application.SentMessage) error {
	if len(batch) == 0 {
		return nil
	}
	return pgx.BeginFunc(ctx, messages.Pool, func(transaction pgx.Tx) error {
		// The row is locked: a partition that moves to another Director is counted
		// by one of them after the other.
		var (
			nextOffset int64
			newestAt   time.Time
		)
		if _, err := transaction.Exec(ctx,
			`INSERT INTO count_progress (topic, partition, next_offset, newest_at) VALUES ($1, $2, 0, 'epoch') ON CONFLICT DO NOTHING`, topic, partition); err != nil {
			return err
		}
		err := transaction.QueryRow(ctx, `SELECT next_offset, newest_at FROM count_progress WHERE topic = $1 AND partition = $2 FOR UPDATE`, topic, partition).
			Scan(&nextOffset, &newestAt)
		if err != nil {
			return err
		}
		// A topic that was made anew begins at zero again, but not in the past.
		fresh := slices.DeleteFunc(slices.Clone(batch), func(message application.SentMessage) bool {
			return message.Offset < nextOffset && !message.At.After(newestAt)
		})
		if len(fresh) == 0 {
			return nil
		}
		showIDs, times := make([]string, len(fresh)), make([]time.Time, len(fresh))
		for index, message := range fresh {
			showIDs[index], times[index] = message.ShowID, message.At
			if message.At.After(newestAt) {
				newestAt = message.At
			}
		}
		if _, err := transaction.Exec(ctx,
			`WITH said AS (
			     SELECT show_id, date_bin($3::interval, at, 'epoch') AS at, count(*) AS messages
			     FROM unnest($1::uuid[], $2::timestamptz[]) AS sent (show_id, at) JOIN shows ON shows.id = show_id GROUP BY 1, 2
			 ), minutes AS (
			     INSERT INTO show_messages (show_id, at, messages) SELECT show_id, at, messages FROM said ORDER BY show_id, at
			     ON CONFLICT (show_id, at) DO UPDATE SET messages = show_messages.messages + EXCLUDED.messages
			 )
			 INSERT INTO show_hours (show_id, hour, performance_id, messages)
			 SELECT show_id, date_trunc('hour', at), $4, sum(messages) FROM said GROUP BY 1, 2 ORDER BY 1, 2
			 ON CONFLICT (show_id, hour, performance_id) DO UPDATE SET messages = show_hours.messages + EXCLUDED.messages`,
			showIDs, times, application.AudienceCountedEvery, betweenSongs); err != nil {
			return err
		}
		_, err = transaction.Exec(ctx,
			`UPDATE count_progress SET next_offset = $3, newest_at = $4 WHERE topic = $1 AND partition = $2`,
			topic, partition, fresh[len(fresh)-1].Offset+1, newestAt)
		return err
	})
}
