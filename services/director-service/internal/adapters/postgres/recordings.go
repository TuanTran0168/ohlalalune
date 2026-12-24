package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/draftdocument"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type recordingStore struct{ connection database.Queryer }

// spaceLock is an arbitrary number that nothing else in this database locks.
const (
	spaceLock               = 7_205_511
	maximumListedRecordings = 500
)

func (store recordingStore) Insert(ctx context.Context, recording recording.Recording) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO recordings (id, title, artist, rights_note, status, original_bytes, has_original, created_at, changed_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		recording.ID, recording.Title, recording.Artist, recording.RightsNote, recording.Status, recording.OriginalBytes, recording.HasOriginal, recording.CreatedAt, recording.ChangedAt)
	return err
}

const selectRecording = `SELECT id::text, title, artist, rights_note, status, failure_reason, upload_id, original_bytes, has_original,
	kind, duration_milliseconds, published_bytes, playable_key, voice_track_key, created_at, changed_at FROM recordings `

func scanRecording(row pgx.CollectableRow) (found recording.Recording, err error) {
	var milliseconds int64
	err = row.Scan(&found.ID, &found.Title, &found.Artist, &found.RightsNote, &found.Status, &found.Failure, &found.UploadID, &found.OriginalBytes, &found.HasOriginal,
		&found.Published.Kind, &milliseconds, &found.Published.Bytes, &found.Published.PlayableKey, &found.Published.VoiceTrackKey, &found.CreatedAt, &found.ChangedAt)
	found.Published.Duration = time.Duration(milliseconds) * time.Millisecond
	return found, err
}

func (store recordingStore) Find(ctx context.Context, recordingID string) (recording.Recording, error) {
	return store.find(ctx, selectRecording+`WHERE id = $1 AND status <> 'removed'`, recordingID)
}

func (store recordingStore) Lock(ctx context.Context, recordingID string) (recording.Recording, error) {
	return store.find(ctx, selectRecording+`WHERE id = $1 AND status <> 'removed' FOR UPDATE`, recordingID)
}

func (store recordingStore) find(ctx context.Context, query, recordingID string) (recording.Recording, error) {
	rows, err := store.connection.Query(ctx, query, recordingID)
	if err != nil {
		return recording.Recording{}, orNotFound(err, recording.ErrNotFound)
	}
	found, err := pgx.CollectExactlyOneRow(rows, scanRecording)
	return found, orNotFound(err, recording.ErrNotFound)
}

func (store recordingStore) Save(ctx context.Context, changed recording.Recording) error {
	published := changed.Published
	_, err := store.connection.Exec(ctx,
		`UPDATE recordings SET status = $2, failure_reason = $3, upload_id = $4, has_original = $5, kind = $6, duration_milliseconds = $7,
		     published_bytes = $8, playable_key = $9, voice_track_key = $10, changed_at = $11 WHERE id = $1`,
		changed.ID, changed.Status, changed.Failure, changed.UploadID, changed.HasOriginal, published.Kind, published.Duration.Milliseconds(),
		published.Bytes, published.PlayableKey, published.VoiceTrackKey, changed.ChangedAt)
	return err
}

func (store recordingStore) List(ctx context.Context) ([]recording.Recording, error) {
	return store.list(ctx, `WHERE status <> 'removed' ORDER BY created_at DESC LIMIT $1`, maximumListedRecordings)
}

func (store recordingStore) ListByIDs(ctx context.Context, recordingIDs []string) ([]recording.Recording, error) {
	return store.list(ctx, `WHERE id = ANY($1::text[]::uuid[]) AND status <> 'removed'`, recordingIDs)
}

func (store recordingStore) list(ctx context.Context, condition string, arguments ...any) ([]recording.Recording, error) {
	rows, err := store.connection.Query(ctx, selectRecording+condition, arguments...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanRecording)
}

func (store recordingStore) ListInUse(ctx context.Context) (map[string]bool, error) {
	recordingIDs, err := store.listIDs(ctx,
		`SELECT recording_id::text FROM programme_recordings
		 UNION SELECT recording_id::text FROM show_recordings JOIN shows ON shows.id = show_id WHERE status = 'scheduled'`)
	inUse := make(map[string]bool, len(recordingIDs))
	for _, recordingID := range recordingIDs {
		inUse[recordingID] = true
	}
	return inUse, err
}

func (store recordingStore) listIDs(ctx context.Context, query string, arguments ...any) ([]string, error) {
	rows, err := store.connection.Query(ctx, query, arguments...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func (store recordingStore) ReserveSpace(ctx context.Context) (int64, error) {
	if _, err := store.connection.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, spaceLock); err != nil {
		return 0, err
	}
	var unfinished int64
	if err := store.connection.QueryRow(ctx, `SELECT count(*) FROM recordings WHERE has_original AND published_bytes = 0`).Scan(&unfinished); err != nil {
		return 0, err
	}
	usedBytes, err := store.UsedBytes(ctx)
	return usedBytes + unfinished*recording.LargestPublished, err
}

func (store recordingStore) UsedBytes(ctx context.Context) (usedBytes int64, err error) {
	err = store.connection.QueryRow(ctx, `SELECT coalesce(sum(published_bytes + CASE WHEN has_original THEN original_bytes ELSE 0 END), 0)::bigint FROM recordings`).Scan(&usedBytes)
	return usedBytes, err
}

func (store recordingStore) Hold(ctx context.Context, recordingIDs []string) error {
	held, err := store.listIDs(ctx, `SELECT id::text FROM recordings WHERE id = ANY($1::text[]::uuid[]) AND status = 'ready' ORDER BY id FOR SHARE`, recordingIDs)
	if err != nil {
		return orNotFound(err, recording.ErrNotReady)
	}
	if len(held) != len(recordingIDs) {
		return recording.ErrNotReady
	}
	return nil
}

func (store recordingStore) KeepForShow(ctx context.Context, showID string, recordingIDs []string) error {
	if _, err := store.connection.Exec(ctx, `DELETE FROM show_recordings WHERE show_id = $1 AND recording_id <> ALL($2::text[]::uuid[])`, showID, recordingIDs); err != nil {
		return err
	}
	_, err := store.connection.Exec(ctx, `INSERT INTO show_recordings (show_id, recording_id) SELECT $1, unnest($2::text[]::uuid[]) ON CONFLICT DO NOTHING`, showID, recordingIDs)
	return err
}

func (store recordingStore) ListOverdue(ctx context.Context, uploadingSince, processingSince time.Time, limit int) ([]string, error) {
	return store.listIDs(ctx,
		`SELECT id::text FROM recordings WHERE (status = 'uploading' AND changed_at <= $1) OR (status = 'processing' AND changed_at <= $2) ORDER BY changed_at LIMIT $3`,
		uploadingSince, processingSince, limit)
}

func (store recordingStore) ListRemoved(ctx context.Context, limit int) ([]recording.Recording, error) {
	return store.list(ctx, `WHERE status = 'removed' ORDER BY changed_at LIMIT $1`, limit)
}

// ListWithOriginals starts with the newest. The oldest ones may be failures
// that keep their file for another attempt, and must not hide the others.
func (store recordingStore) ListWithOriginals(ctx context.Context, limit int) ([]recording.Recording, error) {
	return store.list(ctx, `WHERE has_original AND status IN ('ready', 'failed') ORDER BY changed_at DESC LIMIT $1`, limit)
}

func (store recordingStore) Delete(ctx context.Context, recordingID string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM recordings WHERE id = $1 AND status = 'removed'`, recordingID)
	return err
}

type draftStore struct{ connection database.Queryer }

func (store draftStore) Insert(ctx context.Context, draft application.StoredDraft, now time.Time) error {
	if _, err := store.connection.Exec(ctx, `INSERT INTO programmes (id, seed, draft, created_at) VALUES ($1, $2, $3, $4)`,
		draft.Key, draft.Seed, draftdocument.Of(draft.Draft), now); err != nil {
		return err
	}
	_, err := store.connection.Exec(ctx, `INSERT INTO programme_recordings (programme_id, recording_id) SELECT $1, unnest($2::text[]::uuid[])`, draft.Key, draft.Draft.RecordingIDs())
	return err
}

const selectDraft = `SELECT id::text, seed, draft FROM programmes `

func scanDraft(row pgx.CollectableRow) (found application.StoredDraft, err error) {
	var document draftdocument.Document
	err = row.Scan(&found.Key, &found.Seed, &document)
	found.Draft = draftdocument.ToDraft(document)
	return found, err
}

func (store draftStore) List(ctx context.Context) ([]application.StoredDraft, error) {
	rows, err := store.connection.Query(ctx, selectDraft+`ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanDraft)
}

func (store draftStore) Find(ctx context.Context, key string) (application.StoredDraft, error) {
	rows, err := store.connection.Query(ctx, selectDraft+`WHERE id = $1`, key)
	if err != nil {
		return application.StoredDraft{}, orNotFound(err, application.ErrProgrammeNotFound)
	}
	found, err := pgx.CollectExactlyOneRow(rows, scanDraft)
	return found, orNotFound(err, application.ErrProgrammeNotFound)
}

func (store draftStore) Delete(ctx context.Context, key string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM programmes WHERE id = $1`, key)
	return err
}

func (store draftStore) Count(ctx context.Context) (count int, err error) {
	err = store.connection.QueryRow(ctx, `SELECT count(*) FROM programmes`).Scan(&count)
	return count, err
}
