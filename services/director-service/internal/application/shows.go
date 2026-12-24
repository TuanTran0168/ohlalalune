package application

import (
	"context"
	"errors"
	"fmt"
	"runtime"

	"golang.org/x/sync/errgroup"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

type ShowQueries struct {
	Shows ShowReader
	Clock Clock
}

func (queries ShowQueries) List(ctx context.Context) ([]show.Timeline, error) {
	timelines, err := queries.Shows.ListScheduled(ctx)
	if err != nil {
		return nil, err
	}
	now := queries.Clock.Now()
	current := make([]show.Timeline, 0, len(timelines))
	for _, timeline := range timelines {
		if timeline.Mode == show.ModeLoop || now.Before(timeline.EndsAt()) {
			current = append(current, timeline)
		}
	}
	return current, nil
}

func (queries ShowQueries) Stage(ctx context.Context, showID string) (show.Timeline, show.Cue, error) {
	timeline, err := queries.Shows.Find(ctx, showID)
	if err != nil {
		return show.Timeline{}, show.Cue{}, err
	}
	return timeline, timeline.Resolve(queries.Clock.Now()), nil
}

// VoiceAnalyzer measures how loud a recording is and returns the address of
// the result. It is slow, which is why it runs before a show and never during one.
type VoiceAnalyzer interface {
	Analyze(ctx context.Context, recordingPath string) (voiceTrackURL string, err error)
}

type ImportProgramme struct {
	Work        UnitOfWork
	Identifiers IdentifierGenerator
	Analyzer    VoiceAnalyzer
}

func (useCase ImportProgramme) Execute(ctx context.Context, plan programme.Programme) (show.Timeline, error) {
	if err := useCase.analyzeRecordings(ctx, plan.Performances); err != nil {
		return show.Timeline{}, err
	}
	timeline, requestable, err := programme.Compile(plan, useCase.Identifiers.NewID)
	if err != nil {
		return show.Timeline{}, err
	}
	err = useCase.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Shows.Insert(ctx, timeline, requestable); err != nil {
			return err
		}
		return stores.Announcer.ShowChanged(ctx, timeline)
	})
	return timeline, err
}

func (useCase ImportProgramme) analyzeRecordings(ctx context.Context, performances []programme.PlannedPerformance) error {
	workers, ctx := errgroup.WithContext(ctx)
	workers.SetLimit(runtime.NumCPU())
	for index := range performances {
		planned := &performances[index]
		if planned.RecordingPath == "" {
			continue
		}
		workers.Go(func() error {
			address, err := useCase.Analyzer.Analyze(ctx, planned.RecordingPath)
			if err != nil {
				return fmt.Errorf("recording of %q: %w", planned.Key, err)
			}
			planned.Source.VoiceTrackURL = address
			return nil
		})
	}
	return workers.Wait()
}

const maximumConflictRetries = 5

// ChangeShow applies one change to the newest timeline, and starts again when
// somebody else was faster.
type ChangeShow struct {
	Work  UnitOfWork
	Clock Clock
}

func (useCase ChangeShow) SkipSegment(ctx context.Context, showID string) (show.Timeline, error) {
	return useCase.change(ctx, showID, EventSegmentSkip, func(timeline show.Timeline) (show.Timeline, error) {
		return timeline.SkipCurrent(useCase.Clock.Now())
	})
}

func (useCase ChangeShow) Cancel(ctx context.Context, showID string) (show.Timeline, error) {
	return useCase.change(ctx, showID, EventCancelled, show.Timeline.Cancel)
}

func (useCase ChangeShow) Finish(ctx context.Context, showID string) (show.Timeline, error) {
	return useCase.change(ctx, showID, EventFinished, func(timeline show.Timeline) (show.Timeline, error) {
		return timeline.Finish(useCase.Clock.Now())
	})
}

func (useCase ChangeShow) change(ctx context.Context, showID string, event ShowEventKind, apply func(show.Timeline) (show.Timeline, error)) (show.Timeline, error) {
	for range maximumConflictRetries {
		var changed show.Timeline
		err := useCase.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
			current, err := stores.Shows.Find(ctx, showID)
			if err != nil {
				return err
			}
			if changed, err = apply(current); err != nil {
				return err
			}
			if err := stores.Shows.Save(ctx, changed, event); err != nil {
				return err
			}
			return stores.Announcer.ShowChanged(ctx, changed)
		})
		if !errors.Is(err, ErrRevisionConflict) {
			return changed, err
		}
	}
	return show.Timeline{}, fmt.Errorf("%w, %d times in a row", ErrRevisionConflict, maximumConflictRetries)
}
