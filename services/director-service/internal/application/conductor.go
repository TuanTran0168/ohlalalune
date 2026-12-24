package application

import (
	"context"
	"errors"
	"log/slog"
	"maps"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/songrequest"
)

const (
	LeaseDuration     = 10 * time.Second
	holdEvery         = 2 * time.Second
	conductAhead      = time.Hour
	conductorPause    = 500 * time.Millisecond
	leaseReleaseLimit = 2 * time.Second
	// A step that takes longer than the lease may already be done by somebody else.
	stepLimit = LeaseDuration
	// A room that asks for more is looked at this often.
	weighEncoreEvery = time.Second
	// A show is read again at least this often, in case a clock was corrected.
	lookAgainWithin = time.Minute
)

// LeaseStore keeps two instances from doing the same work. It is only about
// efficiency: the revision check in ShowStore.Save is what keeps shows correct.
type LeaseStore interface {
	// Hold renews the leases of this holder and takes those nobody has, for all
	// shows with one question. It returns the shows this holder has now.
	Hold(ctx context.Context, showIDs []string, holderID string, duration time.Duration) (held []string, err error)
	// Release gives up everything, so the next instance need not wait for the end of the leases.
	Release(ctx context.Context, holderID string) error
}

// ConductedShow is a show that needs decisions, and the version it is in.
type ConductedShow struct {
	ShowID   string
	Revision int64
}

// Conductor makes the decisions of every show at the moment they are due.
type Conductor struct {
	Work     UnitOfWork
	Leases   LeaseStore
	Clock    Clock
	Logger   *slog.Logger
	HolderID string
}

// Run gives every show this instance holds a goroutine that sleeps until the
// next decision. Asking for the leases and noticing changes is one round for all
// of them: a thousand shows cost the database as much as one.
func (conductor Conductor) Run(ctx context.Context) error {
	podium := podium{running: map[string]performance{}}
	defer func() {
		podium.leaveAll()
		// The next instance takes over at once instead of waiting for the leases to end.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), leaseReleaseLimit)
		defer cancel()
		if err := conductor.Leases.Release(ctx, conductor.HolderID); err != nil {
			conductor.Logger.Warn("cannot release the shows", "error", err)
		}
	}()
	ticker := time.NewTicker(holdEvery)
	defer ticker.Stop()
	for {
		held, err := conductor.holdShows(ctx)
		switch {
		case err == nil:
			podium.keepOnly(held, func(show ConductedShow) performance { return conductor.begin(ctx, show) })
		case ctx.Err() == nil:
			// Whoever is conducting goes on: only the revision decides who is right.
			conductor.Logger.Warn("cannot look for shows to conduct", "error", err)
		}
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
	}
}

func (conductor Conductor) holdShows(ctx context.Context) ([]ConductedShow, error) {
	ctx, cancel := context.WithTimeout(ctx, stepLimit)
	defer cancel()
	now := conductor.Clock.Now()
	due, err := conductor.Work.Direct().Shows.ListConducted(ctx, now.Add(conductAhead), now.Add(-show.RetireAfter))
	if err != nil || len(due) == 0 {
		return nil, err
	}
	showIDs := make([]string, len(due))
	for index, conducted := range due {
		showIDs[index] = conducted.ShowID
	}
	held, err := conductor.Leases.Hold(ctx, showIDs, conductor.HolderID, LeaseDuration)
	if err != nil {
		return nil, err
	}
	isHeld := make(map[string]bool, len(held))
	for _, showID := range held {
		isHeld[showID] = true
	}
	return slices.DeleteFunc(due, func(conducted ConductedShow) bool { return !isHeld[conducted.ShowID] }), nil
}

func (conductor Conductor) begin(ctx context.Context, conducted ConductedShow) performance {
	ctx, leave := context.WithCancel(ctx)
	begun := performance{revision: conducted.Revision, hasChanged: make(chan struct{}, 1), leave: leave, isOver: make(chan struct{})}
	go func() {
		defer close(begun.isOver)
		conductor.conduct(ctx, conducted.ShowID, begun.hasChanged)
	}()
	return begun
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
