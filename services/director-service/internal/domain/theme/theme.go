// Package theme says what material the lounge is drawn with, and since when.
package theme

import (
	"slices"
	"time"
)

type Key string

const (
	// LoungeNight is how the lounge has always looked. It cannot be turned off.
	LoungeNight Key = "lounge_night"
	Lacquer     Key = "lacquer"
	OldPrint    Key = "old_print"
	Woodcut     Key = "woodcut"
)

// EveryKey is that of contracts/themes.json, the usual look first.
var EveryKey = []Key{LoungeNight, Lacquer, OldPrint, Woodcut}

func (key Key) IsKnown() bool { return slices.Contains(EveryKey, key) }

// Notice is how long a change is known before it happens. Every open page asks
// for the themes at least once in this time, so all of them change together.
const Notice = 10 * time.Minute

// Change is never altered afterwards, so an old evening keeps its look.
type Change struct {
	// ShowID is empty when the change is about the whole house.
	ShowID string
	// Key is empty when a room follows the house again.
	Key      Key
	StartsAt time.Time
}

// Changes are in the order in which they start.
type Changes []Change

// Newest is the last change of the house, or of one room, also when it has not
// started yet. Without any change the house wears LoungeNight.
func (changes Changes) Newest() map[string]Change {
	newest := map[string]Change{"": {Key: LoungeNight}}
	for _, change := range changes {
		newest[change.ShowID] = change
	}
	return newest
}

// WithoutTheme says what has to change so that nobody wears this theme any more.
func (changes Changes) WithoutTheme(key Key, startsAt time.Time) Changes {
	var needed Changes
	for showID, change := range changes.Newest() {
		if change.Key != key {
			continue
		}
		replacement := Change{ShowID: showID, StartsAt: startsAt}
		if showID == "" {
			replacement.Key = LoungeNight
		}
		needed = append(needed, replacement)
	}
	return needed
}

// Switches are those the staff has changed. Every theme is on at first.
type Switches map[Key]bool

func (switches Switches) IsOn(key Key) bool {
	isOn, isChanged := switches[key]
	return isOn || !isChanged
}
