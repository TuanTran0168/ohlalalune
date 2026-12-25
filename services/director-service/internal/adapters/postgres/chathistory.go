package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

// ChatHistory reads what Messages kept.
type ChatHistory struct{ Pool *pgxpool.Pool }

func (history ChatHistory) ListPage(ctx context.Context, page application.ChatPage) ([]application.KeptMessage, error) {
	rows, err := history.Pool.Query(ctx,
		`SELECT * FROM (
		     SELECT chat_messages.id::text, coalesce(author_guest_id::text, ''), coalesce(display_name, ''), message_text, sent_at
		     FROM chat_messages LEFT JOIN guests ON guests.id = author_guest_id
		     WHERE show_id = $1 AND channel_id = $2 AND ($3 = '' OR chat_messages.id < nullif($3, '')::uuid)
		       AND NOT EXISTS (SELECT FROM guest_blocks WHERE guest_id = $4 AND blocked_guest_id = author_guest_id)
		       AND NOT EXISTS (SELECT FROM guest_mutes WHERE guest_id = author_guest_id AND sent_at < muted_until)
		     ORDER BY chat_messages.id DESC LIMIT $5
		 ) AS newest ORDER BY 1`, page.ShowID, page.ChannelID, page.Before, page.ReaderID, page.Most)
	if err != nil {
		return nil, orNotFound(err, application.ErrMessageNotFound)
	}
	messages, err := pgx.CollectRows(rows, pgx.RowToStructByPos[application.KeptMessage])
	return messages, orNotFound(err, application.ErrMessageNotFound)
}

// Find is for a message that is too old for the archive of the realtime service.
func (history ChatHistory) Find(ctx context.Context, messageID string) (application.ReportedMessage, error) {
	message := application.ReportedMessage{MessageID: messageID}
	err := history.Pool.QueryRow(ctx,
		`SELECT show_id::text, author_guest_id::text, message_text FROM chat_messages WHERE id = $1 AND author_guest_id IS NOT NULL`, messageID).
		Scan(&message.ShowID, &message.AuthorID, &message.Text)
	return message, orNotFound(err, application.ErrMessageNotFound)
}
