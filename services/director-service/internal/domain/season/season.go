// Package season says when the lounge is decorated, and for what.
package season

import (
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
)

type Key string

const (
	Christmas Key = "christmas"
	Tet       Key = "tet"
	MidAutumn Key = "mid_autumn"
)

var EveryKey = []Key{Christmas, Tet, MidAutumn}

func (key Key) IsKnown() bool { return slices.Contains(EveryKey, key) }

// Season lasts from StartsAt until just before EndsAt.
type Season struct {
	Key              Key
	StartsAt, EndsAt time.Time
}

// home is the clock of the lounge. Vietnam has no summer time.
var home = time.FixedZone("Vietnam", int((7 * time.Hour).Seconds()))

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
}

func day(year int, month time.Month, day int) time.Time {
	return time.Date(year, month, day, 0, 0, 0, 0, home)
}

func midnight(at time.Time) time.Time {
	at = at.In(home)
	return day(at.Year(), at.Month(), at.Day())
}

// Between returns the seasons that touch this stretch of time, in order.
func Between(from, until time.Time) []Season {
	var found []Season
	// Christmas reaches into the next year.
	for year := from.In(home).Year() - 1; year <= until.In(home).Year(); year++ {
		for _, key := range EveryKey {
			season := calendar[key](year)
			if season.EndsAt.After(from) && season.StartsAt.Before(until) {
				found = append(found, season)
			}
		}
	}
	slices.SortFunc(found, func(one, other Season) int { return one.StartsAt.Compare(other.StartsAt) })
	return found
}

// Next returns the season of this kind that is on, or else the one that comes next.
func Next(key Key, now time.Time) Season {
	for year := now.In(home).Year() - 1; ; year++ {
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
