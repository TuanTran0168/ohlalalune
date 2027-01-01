package application

import (
	"context"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/season"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

// seasonsReach is how far the calendar goes: back for old evenings that are
// lived through again, and ahead for evenings that are planned.
const seasonsReach = 365 * 24 * time.Hour

const actionSeason = "season_switched"

type SeasonSwitchReader interface {
	ReadSwitches(ctx context.Context) (season.Switches, error)
}

type SeasonStore interface {
	SeasonSwitchReader
	PutSwitch(ctx context.Context, key season.Key, isOn bool, now time.Time) error
}

// Seasons is asked by everybody who opens a page.
type Seasons struct {
	Switches SeasonSwitchReader
	Clock    Clock
}

func (seasons Seasons) List(ctx context.Context) ([]season.Season, error) {
	switches, err := seasons.Switches.ReadSwitches(ctx)
	if err != nil {
		return nil, err
	}
	now := seasons.Clock.Now()
	shown := []season.Season{}
	for _, found := range season.Between(now.Add(-seasonsReach), now.Add(seasonsReach)) {
		if switches.IsOn(found.Key) {
			shown = append(shown, found)
		}
	}
	return season.OneAtATime(shown), nil
}

// SeasonState is a switch as it stands, with the season it is about.
type SeasonState struct {
	season.Season
	IsOn bool
}

// SeasonSwitches come in the order of the calendar, and what is on now comes first.
func (house House) SeasonSwitches(ctx context.Context) ([]SeasonState, error) {
	switches, err := house.Work.Direct().Seasons.ReadSwitches(ctx)
	if err != nil {
		return nil, err
	}
	states := make([]SeasonState, len(season.EveryKey))
	for index, key := range season.EveryKey {
		states[index] = SeasonState{season.Next(key, house.Clock.Now()), switches.IsOn(key)}
	}
	slices.SortFunc(states, func(one, other SeasonState) int { return one.StartsAt.Compare(other.StartsAt) })
	return states, nil
}

func (house House) SwitchSeason(ctx context.Context, member staff.Member, key season.Key, isOn bool) error {
	if !key.IsKnown() {
		return ErrUnknownSwitch
	}
	now := house.Clock.Now()
	return house.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Seasons.PutSwitch(ctx, key, isOn, now); err != nil {
			return err
		}
		action := StaffAction{Action: actionSeason, Subject: string(key), Details: map[string]any{"isOn": isOn}, CreatedAt: now}
		return stores.Staff.RecordAction(ctx, member.ID, action)
	})
}
