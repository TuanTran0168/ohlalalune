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
	if err != nil || len(states) != len(season.EveryKey) || states[0].IsOn || !states[1].IsOn {
		t.Errorf("%+v, %v", states, err)
	}
	if err := house().SwitchSeason(t.Context(), manager, season.Christmas, true); err != nil || !isShown(season.Christmas) {
		t.Errorf("on again: %v", err)
	}
	if err := house().SwitchSeason(t.Context(), manager, "summer", true); !errors.Is(err, application.ErrUnknownSwitch) {
		t.Errorf("%v", err)
	}
}
