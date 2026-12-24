package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
)

// ErrUploadGone means that the object store no longer knows an upload, because
// it was put together or given up.
var ErrUploadGone = errors.New("the object store does not know this upload")

type RecordingStore interface {
	Insert(ctx context.Context, recording recording.Recording) error
	// Find and Lock return recording.ErrNotFound also for a removed recording.
	Find(ctx context.Context, recordingID string) (recording.Recording, error)
	// Lock holds the recording until the transaction ends.
	Lock(ctx context.Context, recordingID string) (recording.Recording, error)
	Save(ctx context.Context, recording recording.Recording) error
	List(ctx context.Context) ([]recording.Recording, error)
	ListByIDs(ctx context.Context, recordingIDs []string) ([]recording.Recording, error)
	// ListInUse names the recordings that a programme or a scheduled show needs.
	ListInUse(ctx context.Context) (map[string]bool, error)
	// ReserveSpace counts the bytes of all files and of those that will be made
	// from them, and lets nobody else count until the transaction ends.
	ReserveSpace(ctx context.Context) (usedBytes int64, err error)
	UsedBytes(ctx context.Context) (int64, error)

	// Hold keeps the recordings from being removed until the transaction ends. It
	// returns recording.ErrNotReady when one of them cannot be played.
	Hold(ctx context.Context, recordingIDs []string) error
	// KeepForShow needs the recordings to be held. A show keeps exactly these:
	// others that it kept before may be removed from now on.
	KeepForShow(ctx context.Context, showID string, recordingIDs []string) error

	ListOverdue(ctx context.Context, uploadingSince, processingSince time.Time, limit int) ([]string, error)
	ListRemoved(ctx context.Context, limit int) ([]recording.Recording, error)
	// ListWithOriginals returns recordings that are done and still have the uploaded file.
	ListWithOriginals(ctx context.Context, limit int) ([]recording.Recording, error)
	Delete(ctx context.Context, recordingID string) error
}

type StoredDraft struct {
	Key   string
	Seed  int64
	Draft programme.Draft
}

type DraftStore interface {
	Insert(ctx context.Context, draft StoredDraft, now time.Time) error
	List(ctx context.Context) ([]StoredDraft, error)
	// Find returns ErrProgrammeNotFound for an unknown key.
	Find(ctx context.Context, key string) (StoredDraft, error)
	Delete(ctx context.Context, key string) error
	Count(ctx context.Context) (int, error)
}

// PreparationCommander asks the media service, through the outbox.
type PreparationCommander interface {
	Prepare(ctx context.Context, recordingID string, expiresAt time.Time) error
}

// Preparation is what the media service did with a recording.
type Preparation struct {
	RecordingID string
	Attempt     time.Time               // recording.AttemptEndsAt of the attempt that is answered
	Failure     recording.FailureReason // empty when it is ready
	Published   recording.Published
}

// RecordingFiles is the object store. An uploaded file is named after its recording.
type RecordingFiles interface {
	BeginUpload(ctx context.Context, recordingID string) (uploadID string, err error)
	// ArrivedParts returns the size of every part, or ErrUploadGone.
	ArrivedParts(ctx context.Context, recordingID, uploadID string) (map[int]int64, error)
	// SignPart returns an address that accepts exactly this part.
	SignPart(ctx context.Context, recordingID, uploadID string, part recording.Part) (address string, err error)
	// Assemble returns ErrUploadGone when it was done before.
	Assemble(ctx context.Context, recordingID, uploadID string) error
	// OriginalBytes is 0 when there is no such file.
	OriginalBytes(ctx context.Context, recordingID string) (int64, error)

	// These three have nothing to do when it is done already.
	AbandonUpload(ctx context.Context, recordingID, uploadID string) error
	DeleteOriginal(ctx context.Context, recordingID string) error
	// DeletePublished finds the files by the recording, because the one who made
	// them may not have lived to tell their names.
	DeletePublished(ctx context.Context, recordingID string) error
}
