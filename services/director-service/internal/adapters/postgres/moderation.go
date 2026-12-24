package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/moderation"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type moderationStore struct{ connection database.Queryer }

func (store moderationStore) Load(ctx context.Context, guestID string) (moderation.State, error) {
	state := moderation.State{GuestID: guestID}
	var mutedUntil *time.Time
	err := store.connection.QueryRow(ctx,
		`SELECT moderation_revision, muted_until,
		        ARRAY(SELECT blocked_guest_id::text FROM guest_blocks WHERE guest_blocks.guest_id = guests.id ORDER BY 1)
		 FROM guests LEFT JOIN guest_mutes ON guest_mutes.guest_id = guests.id WHERE guests.id = $1`, guestID).
		Scan(&state.Revision, &mutedUntil, &state.BlockedGuestIDs)
	if mutedUntil != nil {
		state.MutedUntil = mutedUntil.UTC()
	}
	return state, orNotFound(err, application.ErrGuestUnknown)
}

func (store moderationStore) SaveMute(ctx context.Context, guestID string, until time.Time, reason string) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO guest_mutes (guest_id, muted_until, reason) VALUES ($1, $2, $3)
		 ON CONFLICT (guest_id) DO UPDATE SET muted_until = EXCLUDED.muted_until, reason = EXCLUDED.reason`, guestID, until, reason)
	return err
}

func (store moderationStore) RaiseRevision(ctx context.Context, guestID string) (revision int64, err error) {
	err = store.connection.QueryRow(ctx, `UPDATE guests SET moderation_revision = moderation_revision + 1 WHERE id = $1 RETURNING moderation_revision`, guestID).
		Scan(&revision)
	return revision, err
}

func (store moderationStore) SetBlocked(ctx context.Context, guestID, otherID string, isBlocked bool) error {
	query := `INSERT INTO guest_blocks (guest_id, blocked_guest_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`
	if !isBlocked {
		query = `DELETE FROM guest_blocks WHERE guest_id = $1 AND blocked_guest_id = $2`
	}
	_, err := store.connection.Exec(ctx, query, guestID, otherID)
	if database.HasCode(err, database.CodeForeignKeyViolation, database.CodeInvalidText) {
		return application.ErrGuestUnknown
	}
	return err
}

func (store moderationStore) InsertReport(ctx context.Context, report application.Report, now time.Time) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO chat_reports (message_id, reporter_guest_id, show_id, author_guest_id, message_text, reason, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
		report.Message.MessageID, report.ReporterID, report.Message.ShowID, report.Message.AuthorID, report.Message.Text, report.Reason, now)
	return err
}

func (store moderationStore) CountRecentReporters(ctx context.Context, authorID string, since time.Time) (count int, err error) {
	err = store.connection.QueryRow(ctx,
		`SELECT count(DISTINCT reporter_guest_id) FROM chat_reports WHERE author_guest_id = $1 AND created_at >= $2`, authorID, since).Scan(&count)
	return count, err
}

const maximumListedReports = 200

func (store moderationStore) ListReports(ctx context.Context, showID string) ([]application.ReportSummary, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT message_id, reporter_guest_id::text, author_guest_id::text, message_text, reason, created_at
		 FROM chat_reports WHERE show_id = $1 ORDER BY created_at DESC LIMIT $2`, showID, maximumListedReports)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (application.ReportSummary, error) {
		summary := application.ReportSummary{Report: application.Report{Message: application.ReportedMessage{ShowID: showID}}}
		err := row.Scan(&summary.Message.MessageID, &summary.ReporterID, &summary.Message.AuthorID, &summary.Message.Text, &summary.Reason, &summary.CreatedAt)
		return summary, err
	})
}

func (store moderationStore) BlockedPairs(ctx context.Context, guestIDs []string) ([][2]string, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT guest_id::text, blocked_guest_id::text FROM guest_blocks WHERE guest_id = ANY($1::uuid[]) AND blocked_guest_id = ANY($1::uuid[])`, guestIDs)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (pair [2]string, err error) {
		err = row.Scan(&pair[0], &pair[1])
		return pair, err
	})
}
