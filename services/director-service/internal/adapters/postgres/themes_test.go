package postgres

import (
	"errors"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/theme"
)

func TestTheStaffChooseWhatTheHouseAndARoomLookLike(t *testing.T) {
	manager := newManager(t)
	room, _ := newShow(t, show.ModeLoop)
	now := time.Now().UTC().Truncate(time.Millisecond)
	house := house()
	house.Clock = stubClock{now}
	newestOf := func(showID string) theme.Change {
		t.Helper()
		changes, err := application.Themes{Reader: work().Direct().Themes, Clock: house.Clock}.List(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return changes.Newest()[showID]
	}

	startsAt, err := house.ChooseTheme(t.Context(), manager, "", theme.Lacquer)
	if err != nil || !startsAt.Equal(now.Add(theme.Notice)) {
		t.Fatalf("%v, %v", startsAt, err)
	}
	if found := newestOf(""); found.Key != theme.Lacquer || !found.StartsAt.Equal(startsAt) {
		t.Errorf("%+v", found)
	}
	if _, err := house.ChooseTheme(t.Context(), manager, room.ShowID, theme.Lacquer); err != nil {
		t.Fatal(err)
	}

	house.Clock = stubClock{now.Add(time.Hour)}
	if err := house.SwitchTheme(t.Context(), manager, theme.Lacquer, false); err != nil {
		t.Fatal(err)
	}
	if ofHouse, ofRoom := newestOf(""), newestOf(room.ShowID); ofHouse.Key != theme.LoungeNight || ofRoom.Key != "" {
		t.Errorf("the house wears %q and the room %q", ofHouse.Key, ofRoom.Key)
	}
	if _, err := house.ChooseTheme(t.Context(), manager, "", theme.Lacquer); !errors.Is(err, application.ErrThemeIsOff) {
		t.Errorf("%v", err)
	}
	if err := house.SwitchTheme(t.Context(), manager, theme.Lacquer, true); err != nil {
		t.Fatal(err)
	}

	// Two years later only what still holds is told.
	house.Clock = stubClock{now.Add(2 * 365 * 24 * time.Hour)}
	if found := newestOf(""); found.Key != theme.LoungeNight || found.StartsAt.IsZero() {
		t.Errorf("%+v", found)
	}
}

func TestAThemeThatCannotBeChosenIsRefused(t *testing.T) {
	manager := newManager(t)
	for name, attempt := range map[string]struct {
		showID string
		key    theme.Key
		want   error
	}{
		"no such theme":             {"", "marble", application.ErrUnknownTheme},
		"the house follows nobody":  {"", "", application.ErrUnknownTheme},
		"no such show":              {identifiers.NewID(), theme.Lacquer, application.ErrShowNotFound},
		"this is not an identifier": {"room", theme.Lacquer, application.ErrShowNotFound},
	} {
		if _, err := house().ChooseTheme(t.Context(), manager, attempt.showID, attempt.key); !errors.Is(err, attempt.want) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if err := house().SwitchTheme(t.Context(), manager, theme.LoungeNight, false); !errors.Is(err, application.ErrUsualTheme) {
		t.Errorf("%v", err)
	}
}
