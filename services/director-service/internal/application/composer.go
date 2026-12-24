package application

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

const (
	actionCompose         = "programme_composed"
	actionRemoveProgramme = "programme_removed"

	// Every one of them is compiled for the list, so there is an end.
	maximumDrafts = 200
)

var ErrTooManyProgrammes = errors.New("there are too many programmes, remove one first")

// ComposedLibrary holds the evenings the staff put together.
type ComposedLibrary struct {
	Work   UnitOfWork
	Logger *slog.Logger
}

func (library ComposedLibrary) List(ctx context.Context) ([]ProgrammeEntry, error) {
	drafts, err := library.Work.Direct().Drafts.List(ctx)
	if err != nil {
		return nil, err
	}
	archive, err := archiveOf(ctx, library.Work.Direct(), recordingsOf(drafts...))
	if err != nil {
		return nil, err
	}
	entries := make([]ProgrammeEntry, 0, len(drafts))
	for _, stored := range drafts {
		plan, err := stored.Draft.Plan(stored.Seed, archive)
		if err != nil {
			// One that cannot be performed must not hide all the others.
			library.Logger.Warn("a programme is left out", "programmeKey", stored.Key, "error", err)
			continue
		}
		entries = append(entries, ProgrammeEntry{Key: stored.Key, Plan: plan, IsComposed: true})
	}
	return entries, nil
}

func (library ComposedLibrary) Find(ctx context.Context, key string) (programme.Programme, error) {
	stored, err := library.Work.Direct().Drafts.Find(ctx, key)
	if err != nil {
		return programme.Programme{}, err
	}
	archive, err := archiveOf(ctx, library.Work.Direct(), stored.Draft.RecordingIDs())
	if err != nil {
		return programme.Programme{}, err
	}
	return stored.Draft.Plan(stored.Seed, archive)
}

func recordingsOf(drafts ...StoredDraft) (recordingIDs []string) {
	for _, stored := range drafts {
		recordingIDs = append(recordingIDs, stored.Draft.RecordingIDs()...)
	}
	return recordingIDs
}

// archiveOf finds the recordings by identifier. Unknown ones are left out.
func archiveOf(ctx context.Context, stores Stores, recordingIDs []string) (map[string]recording.Recording, error) {
	found, err := stores.Recordings.ListByIDs(ctx, recordingIDs)
	archive := make(map[string]recording.Recording, len(found))
	for _, item := range found {
		archive[item.ID] = item
	}
	return archive, err
}

// Libraries looks through several shelves, one after another.
type Libraries []ProgrammeLibrary

func (libraries Libraries) List(ctx context.Context) ([]ProgrammeEntry, error) {
	var entries []ProgrammeEntry
	for _, library := range libraries {
		found, err := library.List(ctx)
		if err != nil {
			return nil, err
		}
		entries = append(entries, found...)
	}
	return entries, nil
}

func (libraries Libraries) Find(ctx context.Context, key string) (programme.Programme, error) {
	for _, library := range libraries {
		plan, err := library.Find(ctx, key)
		if !errors.Is(err, ErrProgrammeNotFound) {
			return plan, err
		}
	}
	return programme.Programme{}, ErrProgrammeNotFound
}

// Composer lets the staff put an evening together from recordings and songs of
// the house band.
type Composer struct {
	Work        UnitOfWork
	Identifiers IdentifierGenerator
	Clock       Clock
}

// Compose checks the draft the way it will be performed, so that everything in
// the library can be scheduled.
func (composer Composer) Compose(ctx context.Context, member staff.Member, draft programme.Draft) (key string, err error) {
	now := composer.Clock.Now()
	stored := StoredDraft{Key: composer.Identifiers.NewID(), Seed: now.UnixMilli(), Draft: draft}
	return stored.Key, composer.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Recordings.Hold(ctx, draft.RecordingIDs()); err != nil {
			return err
		}
		if count, err := stores.Drafts.Count(ctx); err != nil {
			return err
		} else if count >= maximumDrafts {
			return ErrTooManyProgrammes
		}
		if err := composer.rehearse(ctx, stores, stored, now); err != nil {
			return err
		}
		if err := stores.Drafts.Insert(ctx, stored, now); err != nil {
			return err
		}
		return writeDown(ctx, stores, now, member, actionCompose, stored.Key, map[string]any{"title": draft.Title})
	})
}

func (composer Composer) rehearse(ctx context.Context, stores Stores, stored StoredDraft, now time.Time) error {
	archive, err := archiveOf(ctx, stores, stored.Draft.RecordingIDs())
	if err != nil {
		return err
	}
	plan, err := stored.Draft.Plan(stored.Seed, archive)
	if err != nil {
		return err
	}
	plan.StartsAt = now
	_, err = programme.Compile(plan, composer.Identifiers.NewID)
	return err
}

// Remove leaves the shows alone that were scheduled from the programme.
func (composer Composer) Remove(ctx context.Context, member staff.Member, key string) error {
	return composer.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		stored, err := stores.Drafts.Find(ctx, key)
		if err != nil {
			return err
		}
		if err := stores.Drafts.Delete(ctx, key); err != nil {
			return err
		}
		return writeDown(ctx, stores, composer.Clock.Now(), member, actionRemoveProgramme, key, map[string]any{"title": stored.Draft.Title})
	})
}
