// Package storage connects the use case to the object store and the local disk.
package storage

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/shared/go/objectstore"
)

type Originals struct{ Store objectstore.Store }

func (originals Originals) Fetch(ctx context.Context, key, path string) error {
	err := originals.Store.Fetch(ctx, key, path, recording.MaximumBytes)
	if errors.Is(err, objectstore.ErrNotFound) {
		return fmt.Errorf("%w: %s", application.ErrOriginalMissing, key)
	}
	return err
}

// keptForever is safe: a name is never used for another recording.
const keptForever = "public, max-age=31536000, immutable"

type Stage struct{ Store objectstore.Store }

func (stage Stage) Publish(ctx context.Context, key, contentType, path string) error {
	return stage.Store.Put(ctx, key, path, objectstore.File{ContentType: contentType, CacheControl: keptForever})
}

// Workshop is a directory on the local disk, with a room for every job.
type Workshop struct{ Directory string }

func (workshop Workshop) Open() (string, func(), error) {
	directory, err := os.MkdirTemp(workshop.Directory, "recording-")
	return directory, func() { _ = os.RemoveAll(directory) }, err
}
