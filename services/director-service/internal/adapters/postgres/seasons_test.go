package postgres

import (
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/season"
)

func TestASeasonThatIsTurnedOffIsNotShown(t *testing.T) {
	manager := newManager(t)
	seasons := application.Seasons{Switches: work().Direct().Seasons, Clock: stubClock{time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)}}
	isShown := func(key season.Key) bool {
		t.Helper()
		found, err := seasons.List(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return slices.ContainsFunc(found, func(season season.Season) bool { return season.Key == key })
	}
	if !isShown(season.Christmas) || !isShown(season.Tet) {
		t.Fatal("every season is on at first")
	}
	if err := house().SwitchSeason(t.Context(), manager, season.Christmas, false); err != nil {
		t.Fatal(err)
	}
	if isShown(season.Christmas) || !isShown(season.Tet) {
		t.Error("only Christmas is off")
	}
	states, err := house().SeasonSwitches(t.Context())
	if err != nil || len(states) != len(season.EveryKey) {
		t.Errorf("%d switches, %v", len(states), err)
	}
	// Their order is that of the calendar, which depends on the day of this test.
	for _, state := range states {
		if state.IsOn == (state.Season.Key == season.Christmas) {
			t.Errorf("%s: is on %v", state.Season.Key, state.IsOn)
		}
	}
	if err := house().SwitchSeason(t.Context(), manager, season.Christmas, true); err != nil || !isShown(season.Christmas) {
		t.Errorf("on again: %v", err)
	}
	if err := house().SwitchSeason(t.Context(), manager, "monsoon", true); !errors.Is(err, application.ErrUnknownSwitch) {
		t.Errorf("%v", err)
	}
}

func TestValentineIsWholeAgainWhenTetIsTurnedOff(t *testing.T) {
	manager := newManager(t)
	// Tet of 2026 covers all of Valentine.
	seasons := application.Seasons{Switches: work().Direct().Seasons, Clock: stubClock{time.Date(2025, 12, 25, 12, 0, 0, 0, time.UTC)}}
	hasValentineIn2026 := func() bool {
		t.Helper()
		found, err := seasons.List(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return slices.ContainsFunc(found, func(shown season.Season) bool {
			return shown.Key == season.Valentine && shown.StartsAt.Year() == 2026
		})
	}
	if hasValentineIn2026() {
		t.Error("Valentine is shown during Tet")
	}
	if err := house().SwitchSeason(t.Context(), manager, season.Tet, false); err != nil {
		t.Fatal(err)
	}
	if !hasValentineIn2026() {
		t.Error("Tet is off, and Valentine is still hidden")
	}
	if err := house().SwitchSeason(t.Context(), manager, season.Tet, true); err != nil {
		t.Fatal(err)
	}
}
