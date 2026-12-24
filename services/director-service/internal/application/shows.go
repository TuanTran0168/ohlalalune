package application

import (
	"context"
	"errors"
	"fmt"
	"runtime"

	"golang.org/x/sync/errgroup"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

type ShowQueries struct {
	Shows ShowReader
	Sales SaleReader
	Door  Door
	Clock Clock
}

// ListedShow is a show on the street outside. Sale is nil when it is free.
type ListedShow struct {
	Timeline show.Timeline
	Sale     *ticketing.Sale
}

func (queries ShowQueries) List(ctx context.Context) ([]ListedShow, error) {
	timelines, err := queries.Shows.ListScheduled(ctx)
	if err != nil {
		return nil, err
	}
	sales, err := queries.Sales.ListSales(ctx)
	if err != nil {
		return nil, err
	}
	now := queries.Clock.Now()
	current := make([]ListedShow, 0, len(timelines))
	for _, timeline := range timelines {
		if timeline.IsOver(now) {
			continue
		}
		listed := ListedShow{Timeline: timeline}
		if sale, exists := sales[timeline.ShowID]; exists {
			listed.Sale = &sale
		}
		current = append(current, listed)
	}
	return current, nil
}

// Announce is one show as it is listed.
func (queries ShowQueries) Announce(ctx context.Context, showID string) (ListedShow, error) {
	timeline, err := queries.Shows.Find(ctx, showID)
	if err != nil {
		return ListedShow{}, err
	}
	if timeline.IsOver(queries.Clock.Now()) {
		return ListedShow{}, ErrShowOver
	}
	sale, err := queries.Sales.FindSale(ctx, showID)
	if errors.Is(err, ticketing.ErrNoSale) {
		return ListedShow{Timeline: timeline}, nil
	}
	return ListedShow{Timeline: timeline, Sale: &sale}, err
}

func (queries ShowQueries) Find(ctx context.Context, showID string) (show.Timeline, error) {
	return queries.Shows.Find(ctx, showID)
}

// Stage shows the songs themselves, so a show with tickets shows it to ticket
// holders only.
func (queries ShowQueries) Stage(ctx context.Context, showID string, identify Identify) (show.Timeline, show.Cue, error) {
	timeline, err := queries.Shows.Find(ctx, showID)
	if err != nil {
		return show.Timeline{}, show.Cue{}, err
	}
	if err := queries.Door.CheckVisitor(ctx, showID, identify); err != nil {
		return show.Timeline{}, show.Cue{}, err
	}
	return timeline, timeline.Resolve(queries.Clock.Now()), nil
}

// VoiceAnalyzer measures how loud a recording is and returns the address of
// the result. It is slow, which is why it runs before a show and never during one.
type VoiceAnalyzer interface {
	Analyze(ctx context.Context, recordingPath string) (voiceTrackURL string, err error)
}

// Addition is more work for the transaction of a change, with the timeline as it
// is after the change.
type Addition func(ctx context.Context, stores Stores, timeline show.Timeline) error

func addAll(ctx context.Context, stores Stores, timeline show.Timeline, additions []Addition) error {
	for _, add := range additions {
		if err := add(ctx, stores, timeline); err != nil {
			return err
		}
	}
	return nil
}

type ImportProgramme struct {
	Work        UnitOfWork
	Identifiers IdentifierGenerator
	Analyzer    VoiceAnalyzer
}

func (useCase ImportProgramme) Execute(ctx context.Context, plan programme.Programme, additions ...Addition) (show.Timeline, error) {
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
		if err := stores.Announcer.ShowChanged(ctx, timeline); err != nil {
			return err
		}
		return addAll(ctx, stores, timeline, additions)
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

func (useCase ChangeShow) Cancel(ctx context.Context, showID string, additions ...Addition) (show.Timeline, error) {
	return useCase.change(ctx, showID, EventCancelled, show.Timeline.Cancel, additions...)
}

func (useCase ChangeShow) Finish(ctx context.Context, showID string) (show.Timeline, error) {
	return useCase.change(ctx, showID, EventFinished, func(timeline show.Timeline) (show.Timeline, error) {
		return timeline.Finish(useCase.Clock.Now())
	})
}

func (useCase ChangeShow) change(ctx context.Context, showID string, event ShowEventKind, apply func(show.Timeline) (show.Timeline, error), additions ...Addition) (show.Timeline, error) {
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
			if err := stores.Announcer.ShowChanged(ctx, changed); err != nil {
				return err
			}
			return addAll(ctx, stores, changed, additions)
		})
		if !errors.Is(err, ErrRevisionConflict) {
			return changed, err
		}
	}
	return show.Timeline{}, fmt.Errorf("%w, %d times in a row", ErrRevisionConflict, maximumConflictRetries)
}
