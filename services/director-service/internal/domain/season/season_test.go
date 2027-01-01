package season

import (
	"slices"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/venue"
)

// The dates of the official calendar of Vietnam.
var feasts = map[int]struct{ tet, midAutumn string }{
	2026: {"2026-02-17", "2026-09-25"},
	2027: {"2027-02-06", "2027-09-15"},
	2028: {"2028-01-26", "2028-10-03"},
	2029: {"2029-02-13", "2029-09-22"},
	2030: {"2030-02-02", "2030-09-12"},
	2031: {"2031-01-23", "2031-10-01"},
	2032: {"2032-02-11", "2032-09-19"},
	2033: {"2033-01-31", "2033-09-08"},
	2034: {"2034-02-19", "2034-09-27"},
	2035: {"2035-02-08", "2035-09-16"},
}

func TestTheFeastsOfTheMoonAreFound(t *testing.T) {
	const oneDay = 24 * time.Hour
	for year, feast := range feasts {
		for _, checked := range []struct {
			key      Key
			expected string
		}{{Tet, feast.tet}, {MidAutumn, feast.midAutumn}} {
			expected, err := time.ParseInLocation(time.DateOnly, checked.expected, venue.Clock)
			if err != nil {
				t.Fatal(err)
			}
			found := calendar[checked.key](year).StartsAt.AddDate(0, 0, daysBeforeFeast)
			if found.Sub(expected).Abs() > oneDay {
				t.Errorf("%s %d: %s instead of %s", checked.key, year, found.Format(time.DateOnly), checked.expected)
			}
		}
	}
}

func TestBetweenFindsWhatIsOnAndWhatComes(t *testing.T) {
	newYear := day(2027, time.January, 1)
	var keys []Key
	for _, season := range Between(newYear, newYear.AddDate(1, 0, 0)) {
		keys = append(keys, season.Key)
	}
	// The Christmas of the old year is still up on the first of January.
	expected := []Key{Christmas, Tet, Valentine, WomensDay, Summer, MidAutumn, Halloween, Daisies, Christmas}
	if len(keys) != len(expected) {
		t.Fatalf("%v", keys)
	}
	for index, key := range expected {
		if keys[index] != key {
			t.Fatalf("%v", keys)
		}
	}
	if found := Between(day(2027, time.January, 2), day(2027, time.January, 20)); len(found) != 0 {
		t.Errorf("%v", found)
	}
}

func TestOnlyOneSeasonAtATime(t *testing.T) {
	for year := range feasts {
		newYear := day(year, time.January, 1)
		between := Between(newYear, newYear.AddDate(1, 0, 0))
		shown := OneAtATime(between)
		for index, season := range shown {
			if !season.StartsAt.Before(season.EndsAt) {
				t.Errorf("%d: %s ends before it starts", year, season.Key)
			}
			if index > 0 && season.StartsAt.Before(shown[index-1].EndsAt) {
				t.Errorf("%d: %s starts during %s", year, season.Key, shown[index-1].Key)
			}
			if season.Key == Tet && season != calendar[Tet](year) {
				t.Errorf("%d: Tet was shortened", year)
			}
		}
	}
}

func TestValentineMakesRoomForTet(t *testing.T) {
	for _, checked := range []struct {
		year     int
		expected []Season
	}{
		// Tet on the 6th of February is over on the 13th.
		{2027, []Season{{Valentine, day(2027, time.February, 13), day(2027, time.February, 15)}}},
		// Tet on the 26th of January is long over.
		{2028, []Season{{Valentine, day(2028, time.February, 7), day(2028, time.February, 15)}}},
		// Tet on the 13th of February covers all of it.
		{2029, nil},
	} {
		var found []Season
		for _, season := range OneAtATime([]Season{calendar[Valentine](checked.year), calendar[Tet](checked.year)}) {
			if season.Key == Valentine {
				found = append(found, season)
			}
		}
		if !slices.Equal(found, checked.expected) {
			t.Errorf("%d: %v instead of %v", checked.year, found, checked.expected)
		}
	}
}

func TestNext(t *testing.T) {
	for _, checked := range []struct{ now, expected time.Time }{
		{day(2026, time.December, 25), day(2026, time.December, 10)},
		{day(2027, time.January, 1), day(2026, time.December, 10)},
		{day(2027, time.January, 2), day(2027, time.December, 10)},
	} {
		if found := Next(Christmas, checked.now); !found.StartsAt.Equal(checked.expected) {
			t.Errorf("%s: %s", checked.now, found.StartsAt)
		}
	}
}

func TestEverySeasonIsOnUntilItIsTurnedOff(t *testing.T) {
	switches := Switches{Tet: false, Christmas: true}
	if switches.IsOn(Tet) || !switches.IsOn(Christmas) || !switches.IsOn(MidAutumn) {
		t.Error(switches)
	}
}
