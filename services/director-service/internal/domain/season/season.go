// Package season says when the lounge is decorated, and for what.
package season

import (
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/venue"
)

type Key string

const (
	Christmas Key = "christmas"
	Tet       Key = "tet"
	MidAutumn Key = "mid_autumn"
	Valentine Key = "valentine"
	WomensDay Key = "womens_day"
	Summer    Key = "summer"
	Halloween Key = "halloween"
	// Daisies are carried through the streets of Hanoi in the last warm weeks.
	Daisies Key = "daisies"
)

// EveryKey starts with what matters most to people who are far from home: the
// feasts of the moon move, and whatever they meet makes room for them.
var EveryKey = []Key{Tet, MidAutumn, Christmas, Valentine, WomensDay, Halloween, Summer, Daisies}

func (key Key) IsKnown() bool { return slices.Contains(EveryKey, key) }

// Season lasts from StartsAt until just before EndsAt.
type Season struct {
	Key              Key
	StartsAt, EndsAt time.Time
}

const (
	newMoon  = 0.0
	fullMoon = 0.5

	daysBeforeFeast   = 10
	daysAfterTet      = 7
	daysAfterFullMoon = 2
)

// calendar knows when each season falls in a year. The feasts of the moon are
// found with its average speed, so a day may be missed: the decorations are up
// long before, and nobody can tell.
var calendar = map[Key]func(year int) Season{
	Christmas: func(year int) Season {
		return Season{Christmas, day(year, time.December, 10), day(year+1, time.January, 2)}
	},
	Tet: func(year int) Season {
		firstDay := midnight(scene.NextPhase(day(year, time.January, 21), newMoon))
		return Season{Tet, firstDay.AddDate(0, 0, -daysBeforeFeast), firstDay.AddDate(0, 0, daysAfterTet)}
	},
	MidAutumn: func(year int) Season {
		feast := midnight(scene.NextPhase(day(year, time.September, 7), fullMoon))
		return Season{MidAutumn, feast.AddDate(0, 0, -daysBeforeFeast), feast.AddDate(0, 0, daysAfterFullMoon)}
	},
	Valentine: func(year int) Season {
		return Season{Valentine, day(year, time.February, 7), day(year, time.February, 15)}
	},
	WomensDay: func(year int) Season {
		return Season{WomensDay, day(year, time.March, 1), day(year, time.March, 9)}
	},
	Summer: func(year int) Season {
		return Season{Summer, day(year, time.June, 1), day(year, time.August, 1)}
	},
	Halloween: func(year int) Season {
		return Season{Halloween, day(year, time.October, 22), day(year, time.November, 1)}
	},
	Daisies: func(year int) Season {
		return Season{Daisies, day(year, time.November, 5), day(year, time.December, 1)}
	},
}

func day(year int, month time.Month, day int) time.Time {
	return time.Date(year, month, day, 0, 0, 0, 0, venue.Clock)
}

func midnight(at time.Time) time.Time {
	at = at.In(venue.Clock)
	return day(at.Year(), at.Month(), at.Day())
}

// Between returns the seasons that touch this stretch of time, in order.
func Between(from, until time.Time) []Season {
	var found []Season
	// Christmas reaches into the next year.
	for year := from.In(venue.Clock).Year() - 1; year <= until.In(venue.Clock).Year(); year++ {
		for _, key := range EveryKey {
			season := calendar[key](year)
			if season.EndsAt.After(from) && season.StartsAt.Before(until) {
				found = append(found, season)
			}
		}
	}
	return inOrder(found)
}

// OneAtATime shortens a season that meets a more important one, and leaves it out
// when nothing remains. The lounge wears only one decoration at once.
func OneAtATime(seasons []Season) []Season {
	byImportance := slices.Clone(seasons)
	slices.SortStableFunc(byImportance, func(one, other Season) int {
		return slices.Index(EveryKey, one.Key) - slices.Index(EveryKey, other.Key)
	})
	kept := []Season{}
	for _, season := range byImportance {
		for _, other := range kept {
			if !season.EndsAt.After(other.StartsAt) || !other.EndsAt.After(season.StartsAt) {
				continue
			}
			if season.StartsAt.Before(other.StartsAt) {
				season.EndsAt = other.StartsAt
			} else {
				season.StartsAt = other.EndsAt
			}
		}
		if season.StartsAt.Before(season.EndsAt) {
			kept = append(kept, season)
		}
	}
	return inOrder(kept)
}

func inOrder(seasons []Season) []Season {
	slices.SortFunc(seasons, func(one, other Season) int { return one.StartsAt.Compare(other.StartsAt) })
	return seasons
}

// Next returns the season of this kind that is on, or else the one that comes next.
func Next(key Key, now time.Time) Season {
	for year := now.In(venue.Clock).Year() - 1; ; year++ {
		if season := calendar[key](year); season.EndsAt.After(now) {
			return season
		}
	}
}

// Switches are those the staff has changed. Every season is on at first.
type Switches map[Key]bool

func (switches Switches) IsOn(key Key) bool {
	isOn, isChanged := switches[key]
	return isOn || !isChanged
}
