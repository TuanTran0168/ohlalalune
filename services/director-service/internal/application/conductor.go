package application

import (
	"context"
	"errors"
	"log/slog"
	"maps"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/songrequest"
)

const (
	conductAhead   = time.Hour
	conductorPause = 500 * time.Millisecond
	// A step that takes longer than the lease may already be done by somebody else.
	stepLimit = LeaseDuration
	// A room that asks for more is looked at this often.
	weighEncoreEvery = time.Second
	// A show is read again at least this often, in case a clock was corrected.
	lookAgainWithin = time.Minute
)

// Conductor makes the decisions of every show at the moment they are due.
type Conductor struct {
	Work     UnitOfWork
	Leases   LeaseStore
	Clock    Clock
	Logger   *slog.Logger
	HolderID string
}

// Run gives every show this instance holds a goroutine that sleeps until the
// next decision.
func (conductor Conductor) Run(ctx context.Context) error {
	return watch{
		Leases: conductor.Leases, Logger: conductor.Logger, HolderID: conductor.HolderID,
		List: func(ctx context.Context) ([]ConductedShow, error) {
			now := conductor.Clock.Now()
			return conductor.Work.Direct().Shows.ListConducted(ctx, now.Add(conductAhead), now.Add(-show.RetireAfter))
		},
		Attend: conductor.conduct,
	}.run(ctx)
}

func (conductor Conductor) conduct(ctx context.Context, showID string, hasChanged <-chan struct{}) {
	settledSlots := map[string]bool{}
	for {
		wait, isDone, err := conductor.Step(ctx, showID, settledSlots)
		if isDone || ctx.Err() != nil {
			return
		}
		if err != nil {
			conductor.Logger.Warn("a decision could not be made yet", "showId", showID, "error", err)
			wait = conductorPause
		}
		timer := time.NewTimer(wait)
		select {
		case <-ctx.Done():
		case <-hasChanged: // a skipped song moves every decision after it
		case <-timer.C:
		}
		timer.Stop()
	}
}

// Step makes at most one decision and tells how long to wait before the next
// look. It reads the show again each time, so a skipped song is noticed.
func (conductor Conductor) Step(ctx context.Context, showID string, settledSlots map[string]bool) (wait time.Duration, isDone bool, err error) {
	ctx, cancel := context.WithTimeout(ctx, stepLimit)
	defer cancel()
	timeline, err := conductor.Work.Direct().Shows.Find(ctx, showID)
	if err != nil {
		return conductorPause, errors.Is(err, ErrShowNotFound), err
	}
	now := conductor.Clock.Now()
	decision := timeline.NextDecision(now, maps.Clone(settledSlots))
	if decision.Kind == show.DecisionNone {
		return 0, true, nil
	}
	if remaining := decision.At.Sub(now); remaining > 0 {
		return min(remaining, lookAgainWithin), false, nil
	}
	switch decision.Kind {
	case show.DecisionNone: // handled above
	case show.DecisionFillSlot:
		err = conductor.fillSlot(ctx, showID, decision.SegmentID, settledSlots)
	case show.DecisionWeighEncore:
		isAdded, encoreErr := conductor.weighEncore(ctx, showID, decision)
		if encoreErr == nil && !isAdded {
			return weighEncoreEvery, false, nil
		}
		err = encoreErr
	case show.DecisionFinish:
		_, err = ChangeShow{Work: conductor.Work, Clock: conductor.Clock}.Finish(ctx, showID)
	case show.DecisionRetireStates:
		err = conductor.retire(ctx, showID)
		return conductorPause, err == nil, err
	}
	if errors.Is(err, ErrRevisionConflict) {
		return 0, false, nil
	}
	if err == nil {
		conductor.Logger.Info("decision made", "showId", showID, "decision", decision.Kind, "segmentId", decision.SegmentID)
	}
	return 0, false, err
}

func (conductor Conductor) fillSlot(ctx context.Context, showID, segmentID string, settledSlots map[string]bool) error {
	return conductor.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		timeline, err := stores.Shows.Find(ctx, showID)
		if err != nil {
			return err
		}
		tallies, err := stores.SongRequests.Tally(ctx, showID)
		if err != nil {
			return err
		}
		winner, wasRequested := songrequest.Choose(tallies, timeline.Performs)
		if !wasRequested {
			settledSlots[segmentID] = true
			return nil
		}
		songs, err := stores.Shows.ListRequestable(ctx, showID)
		if err != nil {
			return err
		}
		for _, song := range songs {
			if song.PerformanceID != winner {
				continue
			}
			changed, err := timeline.FillRequestSlot(segmentID, winner, song.Performance, conductor.Clock.Now())
			if errors.Is(err, show.ErrSlotLocked) {
				settledSlots[segmentID] = true
				return nil
			}
			if err != nil {
				return err
			}
			if err := stores.Shows.Save(ctx, changed, EventRequestChosen); err != nil {
				return err
			}
			return stores.Announcer.ShowChanged(ctx, changed)
		}
		settledSlots[segmentID] = true
		return nil
	})
}

// weighEncore uses the number that the whole room has seen on its screens.
func (conductor Conductor) weighEncore(ctx context.Context, showID string, decision show.Decision) (isAdded bool, err error) {
	err = conductor.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		share, err := stores.Moments.LargestShare(ctx, showID, GestureEncore, decision.At)
		if err != nil || share < decision.EncoreShare {
			return err
		}
		timeline, err := stores.Shows.Find(ctx, showID)
		if err != nil {
			return err
		}
		encore, err := stores.Shows.FindEncore(ctx, showID)
		if err != nil {
			return err
		}
		changed, err := timeline.AddEncore(encore, conductor.Clock.Now())
		if err != nil {
			return err
		}
		if err := stores.Shows.Save(ctx, changed, EventEncoreAdded); err != nil {
			return err
		}
		isAdded = true
		return stores.Announcer.ShowChanged(ctx, changed)
	})
	if errors.Is(err, show.ErrNoEncore) {
		return false, nil // the goodbye is almost over, or was skipped
	}
	return isAdded, err
}

// retire removes the state of an old show from the compacted topics.
func (conductor Conductor) retire(ctx context.Context, showID string) error {
	return conductor.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		tableIDs, err := stores.Tables.ListIDs(ctx, showID)
		if err != nil {
			return err
		}
		for _, tableID := range tableIDs {
			if err := stores.Announcer.TableRetired(ctx, showID, tableID); err != nil {
				return err
			}
		}
		if err := stores.Announcer.ShowRetired(ctx, showID); err != nil {
			return err
		}
		return stores.Shows.MarkRetired(ctx, showID)
	})
}
