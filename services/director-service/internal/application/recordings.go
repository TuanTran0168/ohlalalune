package application

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

const (
	actionUpload          = "recording_uploaded"
	actionRetry           = "recording_retried"
	actionRemoveRecording = "recording_removed"

	abandonLimit = 5 * time.Second
)

// Recordings is the archive of the house. The files themselves never pass
// through here: browsers talk to the object store with addresses signed here.
type Recordings struct {
	Work        UnitOfWork
	Files       RecordingFiles
	Identifiers IdentifierGenerator
	Clock       Clock
	LimitBytes  int64
}

type ArchivedRecording struct {
	recording.Recording
	IsInUse bool
}

type Archive struct {
	Recordings []ArchivedRecording
	UsedBytes  int64
	LimitBytes int64
}

func (recordings Recordings) List(ctx context.Context) (Archive, error) {
	store := recordings.Work.Direct().Recordings
	found, listErr := store.List(ctx)
	inUse, useErr := store.ListInUse(ctx)
	usedBytes, spaceErr := store.UsedBytes(ctx)
	archive := Archive{Recordings: make([]ArchivedRecording, len(found)), UsedBytes: usedBytes, LimitBytes: recordings.LimitBytes}
	for index, recording := range found {
		archive.Recordings[index] = ArchivedRecording{recording, inUse[recording.ID]}
	}
	return archive, errors.Join(listErr, useErr, spaceErr)
}

type RecordingDetails struct {
	Title      string
	Artist     string
	RightsNote string
	HasRights  bool
	Bytes      int64
}

// Begin reserves the space before the first byte is sent, so that many uploads
// at once cannot fill the store together.
func (recordings Recordings) Begin(ctx context.Context, member staff.Member, details RecordingDetails) (recording.Recording, error) {
	if !details.HasRights {
		return recording.Recording{}, recording.ErrRightsMissing
	}
	now := recordings.Clock.Now()
	announced, err := recording.Announce(recordings.Identifiers.NewID(), details.Title, details.Artist, details.RightsNote, details.Bytes, now)
	if err != nil {
		return announced, err
	}
	return announced, recordings.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		usedBytes, err := stores.Recordings.ReserveSpace(ctx)
		if err != nil {
			return err
		}
		if usedBytes+announced.OriginalBytes+recording.LargestPublished > recordings.LimitBytes {
			return recording.ErrStorageFull
		}
		if err := stores.Recordings.Insert(ctx, announced); err != nil {
			return err
		}
		return writeDown(ctx, stores, now, member, actionUpload, announced.ID,
			map[string]any{"title": announced.Title, "artist": announced.Artist, "rightsNote": announced.RightsNote, "hasRights": true})
	})
}

type SignedPart struct {
	recording.Part
	URL string
}

// SignParts returns addresses only for what has not arrived. After a lost
// connection the same question continues the upload.
func (recordings Recordings) SignParts(ctx context.Context, recordingID string) ([]SignedPart, error) {
	uploading, err := recordings.openUpload(ctx, recordingID)
	if err != nil {
		return nil, err
	}
	arrived, err := recordings.Files.ArrivedParts(ctx, uploading.ID, uploading.UploadID)
	if errors.Is(err, ErrUploadGone) {
		return []SignedPart{}, nil // put together already: only the completion is missing
	}
	if err != nil {
		return nil, err
	}
	missing := uploading.MissingParts(arrived)
	signed := make([]SignedPart, len(missing))
	for index, part := range missing {
		address, err := recordings.Files.SignPart(ctx, uploading.ID, uploading.UploadID, part)
		if err != nil {
			return nil, err
		}
		signed[index] = SignedPart{part, address}
	}
	return signed, nil
}

// openUpload asks the object store outside the transaction, and gives its
// answer back when another request was faster.
func (recordings Recordings) openUpload(ctx context.Context, recordingID string) (recording.Recording, error) {
	known, err := recordings.Work.Direct().Recordings.Find(ctx, recordingID)
	if err != nil {
		return known, err
	}
	if known.Status != recording.Uploading {
		return known, recording.ErrUploadOver
	}
	if known.UploadID != "" {
		return known, nil
	}
	uploadID, err := recordings.Files.BeginUpload(ctx, known.ID)
	if err != nil {
		return known, err
	}
	err = recordings.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if known, err = stores.Recordings.Lock(ctx, recordingID); err != nil {
			return err
		}
		if known.Status != recording.Uploading {
			return recording.ErrUploadOver
		}
		if known.UploadID != "" {
			return nil
		}
		known.UploadID = uploadID
		return stores.Recordings.Save(ctx, known)
	})
	if known.UploadID != uploadID || err != nil {
		// Also when the browser has left: nobody else knows this upload.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), abandonLimit)
		defer cancel()
		err = errors.Join(err, recordings.Files.AbandonUpload(ctx, recordingID, uploadID))
	}
	return known, err
}

// Complete asks the object store what has arrived. The browser is not trusted
// to know, and may repeat this.
func (recordings Recordings) Complete(ctx context.Context, recordingID string) (recording.Recording, error) {
	known, err := recordings.Work.Direct().Recordings.Find(ctx, recordingID)
	if err != nil || known.IsUploaded() {
		return known, err
	}
	if err := recordings.assemble(ctx, known); err != nil {
		return known, err
	}
	return recordings.change(ctx, recordingID, func(ctx context.Context, stores Stores, current recording.Recording) (recording.Recording, error) {
		if current.IsUploaded() {
			return current, nil
		}
		return recordings.prepare(ctx, stores, current, recording.Recording.Process)
	})
}

func (recordings Recordings) assemble(ctx context.Context, uploading recording.Recording) error {
	if uploading.UploadID == "" {
		return recording.ErrUploadIncomplete
	}
	arrived, err := recordings.Files.ArrivedParts(ctx, uploading.ID, uploading.UploadID)
	if err == nil {
		if len(uploading.MissingParts(arrived)) > 0 {
			return recording.ErrUploadIncomplete
		}
		err = recordings.Files.Assemble(ctx, uploading.ID, uploading.UploadID)
	}
	if !errors.Is(err, ErrUploadGone) {
		return err
	}
	// An earlier request put the file together and did not come back.
	bytes, err := recordings.Files.OriginalBytes(ctx, uploading.ID)
	if err == nil && bytes != uploading.OriginalBytes {
		return recording.ErrUploadIncomplete
	}
	return err
}

func (recordings Recordings) Retry(ctx context.Context, member staff.Member, recordingID string) (recording.Recording, error) {
	return recordings.change(ctx, recordingID, func(ctx context.Context, stores Stores, current recording.Recording) (recording.Recording, error) {
		changed, err := recordings.prepare(ctx, stores, current, recording.Recording.Retry)
		if err != nil {
			return current, err
		}
		return changed, writeDown(ctx, stores, changed.ChangedAt, member, actionRetry, changed.ID, map[string]any{"title": changed.Title})
	})
}

func (recordings Recordings) prepare(ctx context.Context, stores Stores, current recording.Recording, start func(recording.Recording, time.Time) (recording.Recording, error)) (recording.Recording, error) {
	changed, err := start(current, recordings.Clock.Now())
	if err != nil {
		return current, err
	}
	return changed, stores.Preparations.Prepare(ctx, changed.ID, changed.AttemptEndsAt())
}

// Remove only hides the recording. The Archivist deletes the files, however
// often the object store fails until then.
func (recordings Recordings) Remove(ctx context.Context, member staff.Member, recordingID string) error {
	_, err := recordings.change(ctx, recordingID, func(ctx context.Context, stores Stores, current recording.Recording) (recording.Recording, error) {
		inUse, err := stores.Recordings.ListInUse(ctx)
		if err != nil {
			return current, err
		}
		if inUse[recordingID] {
			return current, recording.ErrInUse
		}
		changed := current.Remove(recordings.Clock.Now())
		return changed, writeDown(ctx, stores, changed.ChangedAt, member, actionRemoveRecording, changed.ID, map[string]any{"title": changed.Title})
	})
	return err
}

// Settle writes down what the media service answered. Answers may be repeated,
// late, or about something that was removed in the meantime.
func (recordings Recordings) Settle(ctx context.Context, answer Preparation) error {
	_, err := recordings.change(ctx, answer.RecordingID, func(_ context.Context, _ Stores, current recording.Recording) (recording.Recording, error) {
		now := recordings.Clock.Now()
		if answer.Failure != "" {
			changed, _ := current.Fail(answer.Failure, answer.Attempt, now)
			return changed, nil
		}
		changed, _ := current.Publish(answer.Published, now)
		return changed, nil
	})
	if errors.Is(err, recording.ErrNotFound) {
		return recordings.Files.DeletePublished(ctx, answer.RecordingID)
	}
	return err
}

type recordingChange func(ctx context.Context, stores Stores, current recording.Recording) (recording.Recording, error)

func (recordings Recordings) change(ctx context.Context, recordingID string, apply recordingChange) (changed recording.Recording, err error) {
	err = recordings.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		current, err := stores.Recordings.Lock(ctx, recordingID)
		if err != nil {
			return err
		}
		if changed, err = apply(ctx, stores, current); err != nil || changed == current {
			return err
		}
		return stores.Recordings.Save(ctx, changed)
	})
	return changed, err
}

const (
	archiveEvery = 15 * time.Second
	archiveBatch = 50
	archiveLimit = time.Minute
)

// Archivist closes what nobody will finish and deletes files nobody needs. It
// only looks at what is stored, so it carries on after any crash.
type Archivist struct {
	Recordings Recordings
	Logger     *slog.Logger
}

func (archivist Archivist) Run(ctx context.Context) error {
	ticker := time.NewTicker(archiveEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
			if err := archivist.Tidy(ctx); err != nil && ctx.Err() == nil {
				archivist.Logger.Warn("some recordings wait for the next round", "error", err)
			}
		}
	}
}

func (archivist Archivist) Tidy(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, archiveLimit)
	defer cancel()
	return errors.Join(archivist.closeOverdue(ctx), archivist.dropOriginals(ctx), archivist.forgetRemoved(ctx))
}

func (archivist Archivist) closeOverdue(ctx context.Context) error {
	recordings := archivist.Recordings
	now := recordings.Clock.Now()
	overdue, err := recordings.Work.Direct().Recordings.ListOverdue(ctx, now.Add(-recording.UploadLimit), now.Add(-recording.ProcessingLimit), archiveBatch)
	problems := []error{err}
	for _, recordingID := range overdue {
		_, err := recordings.change(ctx, recordingID, func(_ context.Context, _ Stores, current recording.Recording) (recording.Recording, error) {
			changed, _ := current.Overdue(now)
			return changed, nil
		})
		problems = append(problems, err)
	}
	return errors.Join(problems...)
}

// dropOriginals keeps small stores from holding every song twice.
func (archivist Archivist) dropOriginals(ctx context.Context) error {
	recordings := archivist.Recordings
	done, err := recordings.Work.Direct().Recordings.ListWithOriginals(ctx, archiveBatch)
	problems := []error{err}
	for _, finished := range done {
		if finished.NeedsOriginal() {
			continue
		}
		err := recordings.Files.DeleteOriginal(ctx, finished.ID)
		if err == nil {
			_, err = recordings.change(ctx, finished.ID, func(_ context.Context, _ Stores, current recording.Recording) (recording.Recording, error) {
				return current.WithoutOriginal(), nil
			})
		}
		problems = append(problems, err)
	}
	return errors.Join(problems...)
}

func (archivist Archivist) forgetRemoved(ctx context.Context) error {
	recordings := archivist.Recordings
	store := recordings.Work.Direct().Recordings
	removed, err := store.ListRemoved(ctx, archiveBatch)
	problems := []error{err}
	for _, gone := range removed {
		// The upload goes first: until then it could still become a file.
		var err error
		if gone.UploadID != "" {
			err = recordings.Files.AbandonUpload(ctx, gone.ID, gone.UploadID)
		}
		err = errors.Join(err, recordings.Files.DeleteOriginal(ctx, gone.ID), recordings.Files.DeletePublished(ctx, gone.ID))
		switch {
		case err != nil:
		case gone.UploadID == "" || recordings.Clock.Now().Sub(gone.ChangedAt) >= recording.AddressLifetime:
			err = store.Delete(ctx, gone.ID)
		case gone.HasOriginal:
			// Parts that are on their way may still arrive, so it is looked at
			// again. Until then it takes no space.
			err = store.Save(ctx, gone.WithoutOriginal())
		}
		problems = append(problems, err)
	}
	return errors.Join(problems...)
}
