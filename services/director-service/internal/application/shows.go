package application

import (
	"context"
	"errors"
	"fmt"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

type ShowQueries struct {
	Work  UnitOfWork
	Shows RevisionReader
	Sales SaleReader
	Door  Door
	Clock Clock
}

// ListedShow is a show on the street outside. Sale is nil when it is free.
type ListedShow struct {
	Timeline show.Timeline
	Sale     *ticketing.Sale
}

// List returns one page of the calendar and the name of the next one, which is
// empty after the last.
func (queries ShowQueries) List(ctx context.Context, page string) (current []ListedShow, nextPage string, err error) {
	found, err := queries.Shows.ListScheduled(ctx, page)
	if err != nil {
		return nil, "", err
	}
	if found.HasMore {
		nextPage = found.Shows[len(found.Shows)-1].ShowID
	}
	sales, err := queries.Sales.ListSales(ctx)
	if err != nil {
		return nil, "", err
	}
	now := queries.Clock.Now()
	current = make([]ListedShow, 0, len(found.Shows))
	for _, timeline := range found.Shows {
		if timeline.IsOver(now) {
			continue
		}
		listed := ListedShow{Timeline: timeline}
		if sale, exists := sales[timeline.ShowID]; exists {
			listed.Sale = &sale
		}
		current = append(current, listed)
	}
	return current, nextPage, nil
}

// ListTickets returns the shows a guest may walk into with a ticket, now or later.
func (queries ShowQueries) ListTickets(ctx context.Context, visitor guest.Guest) ([]ListedShow, error) {
	showIDs, err := queries.Work.Direct().Tickets.ListTickets(ctx, visitor.ID)
	if err != nil {
		return nil, err
	}
	tickets := make([]ListedShow, 0, len(showIDs))
	for _, showID := range showIDs {
		listed, err := queries.Announce(ctx, showID)
		if errors.Is(err, ErrShowOver) {
			continue // it ended a moment ago
		}
		if err != nil {
			return nil, err
		}
		tickets = append(tickets, listed)
	}
	return tickets, nil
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

// SetList is as new as the revision the browser knows of. Its songs are shown to
// the same people as the stage.
func (queries ShowQueries) SetList(ctx context.Context, showID string, revision int64, identify Identify) (songs []show.ListedSong, today []show.PartOfToday, err error) {
	timeline, err := queries.Shows.FindSince(ctx, showID, revision)
	if err != nil {
		return nil, nil, err
	}
	if err := queries.Door.CheckVisitor(ctx, showID, identify); err != nil {
		return nil, nil, err
	}
	now := queries.Clock.Now()
	return timeline.SetList(now), timeline.Today(now), nil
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
}

func (useCase ImportProgramme) Execute(ctx context.Context, plan programme.Programme, additions ...Addition) (show.Timeline, error) {
	evening, err := programme.Compile(plan, useCase.Identifiers.NewID)
	if err != nil {
		return show.Timeline{}, err
	}
	timeline := evening.Timeline
	err = useCase.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Shows.Insert(ctx, evening); err != nil {
			return err
		}
		if len(plan.RecordingIDs) > 0 {
			if err := useCase.keepRecordings(ctx, stores, timeline.ShowID, plan.RecordingIDs); err != nil {
				return err
			}
		}
		if err := stores.Announcer.ShowChanged(ctx, timeline); err != nil {
			return err
		}
		return addAll(ctx, stores, timeline, additions)
	})
	return timeline, err
}

// keepRecordings makes sure that nobody removes a song before the show is over.
func (useCase ImportProgramme) keepRecordings(ctx context.Context, stores Stores, showID string, recordingIDs []string) error {
	if err := stores.Recordings.Hold(ctx, recordingIDs); err != nil {
		return err
	}
	return stores.Recordings.KeepForShow(ctx, showID, recordingIDs)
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
