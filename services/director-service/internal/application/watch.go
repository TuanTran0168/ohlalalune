package application

import (
	"context"
	"log/slog"
	"slices"
	"time"
)

const (
	LeaseDuration     = 10 * time.Second
	holdEvery         = 2 * time.Second
	leaseReleaseLimit = 2 * time.Second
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

// ConductedShow is a show that needs somebody, and the version it is in.
type ConductedShow struct {
	ShowID   string
	Revision int64
}

// watch gives every show that this instance holds one goroutine. Asking for the
// leases and noticing changes is one round for all of them: a thousand shows cost
// the database as much as one.
type watch struct {
	Leases   LeaseStore
	Logger   *slog.Logger
	HolderID string
	// List returns the shows that need somebody now.
	List func(ctx context.Context) ([]ConductedShow, error)
	// Attend stays with one show until it is over or the context ends.
	Attend func(ctx context.Context, showID string, hasChanged <-chan struct{})
}

func (watch watch) run(ctx context.Context) error {
	podium := podium{running: map[string]performance{}}
	defer func() {
		podium.leaveAll()
		// The next instance takes over at once instead of waiting for the leases to end.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), leaseReleaseLimit)
		defer cancel()
		if err := watch.Leases.Release(ctx, watch.HolderID); err != nil {
			watch.Logger.Warn("cannot release the shows", "holder", watch.HolderID, "error", err)
		}
	}()
	ticker := time.NewTicker(holdEvery)
	defer ticker.Stop()
	for {
		held, err := watch.hold(ctx)
		switch {
		case err == nil:
			podium.keepOnly(held, func(show ConductedShow) performance { return watch.begin(ctx, show) })
		case ctx.Err() == nil:
			// Whoever is at work goes on: only the revision decides who is right.
			watch.Logger.Warn("cannot look for shows to attend", "holder", watch.HolderID, "error", err)
		}
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
	}
}

func (watch watch) hold(ctx context.Context) ([]ConductedShow, error) {
	ctx, cancel := context.WithTimeout(ctx, LeaseDuration)
	defer cancel()
	due, err := watch.List(ctx)
	if err != nil || len(due) == 0 {
		return nil, err
	}
	showIDs := make([]string, len(due))
	for index, conducted := range due {
		showIDs[index] = conducted.ShowID
	}
	held, err := watch.Leases.Hold(ctx, showIDs, watch.HolderID, LeaseDuration)
	if err != nil {
		return nil, err
	}
	isHeld := make(map[string]bool, len(held))
	for _, showID := range held {
		isHeld[showID] = true
	}
	return slices.DeleteFunc(due, func(conducted ConductedShow) bool { return !isHeld[conducted.ShowID] }), nil
}

func (watch watch) begin(ctx context.Context, conducted ConductedShow) performance {
	ctx, leave := context.WithCancel(ctx)
	begun := performance{revision: conducted.Revision, hasChanged: make(chan struct{}, 1), leave: leave, isOver: make(chan struct{})}
	go func() {
		defer close(begun.isOver)
		watch.Attend(ctx, conducted.ShowID, begun.hasChanged)
	}()
	return begun
}
