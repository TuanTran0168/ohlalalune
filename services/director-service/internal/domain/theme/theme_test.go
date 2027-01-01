package theme

import (
	"testing"
	"time"
)

var evening = time.Date(2027, 1, 1, 20, 0, 0, 0, time.UTC)

func TestTheHouseWearsItsUsualLookUntilSomebodyChangesIt(t *testing.T) {
	if newest := (Changes{}).Newest()[""]; newest.Key != LoungeNight {
		t.Errorf("%+v", newest)
	}
	changes := Changes{{Key: Lacquer, StartsAt: evening}, {ShowID: "room", Key: LoungeNight, StartsAt: evening}}
	newest := changes.Newest()
	if newest[""].Key != Lacquer || newest["room"].Key != LoungeNight {
		t.Errorf("%+v", newest)
	}
}

func TestAThemeThatIsTurnedOffIsTakenDownWhereItIsWorn(t *testing.T) {
	changes := Changes{
		{Key: Lacquer, StartsAt: evening},
		{ShowID: "lacquered", Key: Lacquer, StartsAt: evening},
		{ShowID: "changed since", Key: Lacquer, StartsAt: evening},
		{ShowID: "changed since", StartsAt: evening.Add(time.Hour)},
	}
	after := evening.Add(2 * time.Hour)
	needed := changes.WithoutTheme(Lacquer, after)
	newest := append(changes, needed...).Newest()
	if len(needed) != 2 || newest[""].Key != LoungeNight || newest["lacquered"].Key != "" || !newest[""].StartsAt.Equal(after) {
		t.Errorf("%+v", needed)
	}
}
