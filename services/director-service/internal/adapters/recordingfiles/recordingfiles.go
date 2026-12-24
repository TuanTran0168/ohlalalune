// Package recordingfiles keeps uploaded songs in an object store.
package recordingfiles

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/shared/go/objectstore"
)

// addressLifetime is long enough for a slow connection to send one part.
const addressLifetime = time.Hour

type Files struct {
	Originals objectstore.Store
	Published objectstore.Store
}

func (files Files) BeginUpload(ctx context.Context, recordingID string) (string, error) {
	return files.Originals.BeginUpload(ctx, recordingID)
}

func (files Files) ArrivedParts(ctx context.Context, recordingID, uploadID string) (map[int]int64, error) {
	parts, err := files.Originals.ListParts(ctx, recordingID, uploadID)
	arrived := make(map[int]int64, len(parts))
	for _, part := range parts {
		arrived[int(part.Number)] = part.Bytes
	}
	return arrived, asUploadGone(err)
}

func (files Files) SignPart(ctx context.Context, recordingID, uploadID string, part recording.Part) (string, error) {
	return files.Originals.SignPart(ctx, recordingID, uploadID, int32(part.Number), part.Bytes, addressLifetime)
}

func (files Files) Assemble(ctx context.Context, recordingID, uploadID string) error {
	parts, err := files.Originals.ListParts(ctx, recordingID, uploadID)
	if err == nil {
		err = files.Originals.FinishUpload(ctx, recordingID, uploadID, parts)
	}
	return asUploadGone(err)
}

func (files Files) OriginalBytes(ctx context.Context, recordingID string) (int64, error) {
	bytes, err := files.Originals.Size(ctx, recordingID)
	if errors.Is(err, objectstore.ErrNotFound) {
		return 0, nil
	}
	return bytes, err
}

func (files Files) AbandonUpload(ctx context.Context, recordingID, uploadID string) error {
	return files.Originals.AbortUpload(ctx, recordingID, uploadID)
}

func (files Files) DeleteOriginal(ctx context.Context, recordingID string) error {
	return files.Originals.Delete(ctx, recordingID)
}

func (files Files) DeletePublished(ctx context.Context, published recording.Published) error {
	var problems []error
	for _, key := range []string{published.PlayableKey, published.VoiceTrackKey} {
		if key != "" {
			problems = append(problems, files.Published.Delete(ctx, key))
		}
	}
	return errors.Join(problems...)
}

func asUploadGone(err error) error {
	if errors.Is(err, objectstore.ErrNotFound) {
		return application.ErrUploadGone
	}
	return err
}
