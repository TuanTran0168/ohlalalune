package application

import (
	"context"
	"fmt"
	"slices"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// SeedOutcome is what became of one file with a music room.
type SeedOutcome string

const (
	SeedOpened  SeedOutcome = "opened"
	SeedChanged SeedOutcome = "changed"
	SeedKept    SeedOutcome = "kept"
)

// Seed opens a room that is missing and brings one that is open up to date. Run
// again it changes nothing. A room is found by its title, and one that the staff
// opened under the same title stays as they made it.
func (rooms Rooms) Seed(ctx context.Context, plan programme.Programme) (show.Timeline, SeedOutcome, error) {
	if plan.Mode != show.ModeLoop {
		return show.Timeline{}, "", fmt.Errorf("%q: %w", plan.Title, show.ErrNotARoom)
	}
	open, err := rooms.List(ctx)
	if err != nil {
		return show.Timeline{}, "", err
	}
	index := slices.IndexFunc(open, func(room OpenRoom) bool { return room.Timeline.Title == plan.Title })
	if index < 0 {
		timeline, err := rooms.Importer.Execute(ctx, plan)
		return timeline, SeedOpened, err
	}
	found := open[index]
	if !found.IsFromFile {
		return found.Timeline, SeedKept, nil
	}
	round, err := programme.Compile(plan, rooms.Identifiers.NewID)
	if err != nil || found.house().HasProgrammeOf(round.Timeline) {
		return found.Timeline, SeedKept, err
	}
	var changed show.Timeline
	err = rooms.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Rooms.Lock(ctx, found.ShowID); err != nil {
			return err
		}
		room, err := stores.Rooms.Find(ctx, found.ShowID)
		if err != nil {
			return err
		}
		changed, err = room.playOn(ctx, stores, round.Timeline, rooms.Clock.Now())
		return err
	})
	return changed, SeedChanged, err
}
