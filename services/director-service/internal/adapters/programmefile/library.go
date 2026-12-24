package programmefile

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
)

const extension = ".yaml"

// Library is a directory of programmes. Its files were reviewed and checked
// before they were put there.
type Library struct{ Directory string }

func (library Library) List(ctx context.Context) ([]application.ProgrammeEntry, error) {
	files, err := os.ReadDir(library.Directory)
	if err != nil {
		return nil, fmt.Errorf("programmes: %w", err)
	}
	entries := []application.ProgrammeEntry{}
	for _, file := range files {
		key, isProgramme := strings.CutSuffix(file.Name(), extension)
		if file.IsDir() || !isProgramme {
			continue
		}
		plan, err := library.read(ctx, file.Name())
		if err != nil {
			return nil, err
		}
		entries = append(entries, application.ProgrammeEntry{Key: key, Plan: plan})
	}
	return entries, nil
}

// Find compares the key with the names in the directory and never builds a path
// from it, so a key cannot lead anywhere else.
func (library Library) Find(ctx context.Context, key string) (programme.Programme, error) {
	entries, err := library.List(ctx)
	if err != nil {
		return programme.Programme{}, err
	}
	for _, entry := range entries {
		if entry.Key == key {
			return entry.Plan, nil
		}
	}
	return programme.Programme{}, application.ErrProgrammeNotFound
}

func (library Library) read(ctx context.Context, name string) (programme.Programme, error) {
	if err := ctx.Err(); err != nil {
		return programme.Programme{}, err
	}
	file, err := os.Open(filepath.Join(library.Directory, name))
	if err != nil {
		return programme.Programme{}, err
	}
	defer file.Close()
	plan, err := Read(file, library.Directory)
	if err != nil {
		return plan, fmt.Errorf("%s: %w", name, err)
	}
	return plan, nil
}
