package show

import (
	"maps"
	"slices"
)

// HouseTune is a tune that the band in the browser knows by heart.
type HouseTune struct {
	BeatsPerMinute int
}

// houseTunes are all of them, by arrangement key. A new one is one entry here,
// its key in the contracts and its notes in the lounge.
var houseTunes = map[string]HouseTune{
	// Written for this project.
	"rain_waltz":     {BeatsPerMinute: 96},
	"moon_bolero":    {BeatsPerMinute: 90},
	"late_ballad":    {BeatsPerMinute: 68},
	"pine_slow_rock": {BeatsPerMinute: 66},
	"porch_bossa":    {BeatsPerMinute: 124},
	"cellar_swing":   {BeatsPerMinute: 132},
	// So old that they belong to everybody, see music-rights.md.
	"greensleeves":   {BeatsPerMinute: 126},
	"auld_lang_syne": {BeatsPerMinute: 96},
	"amazing_grace":  {BeatsPerMinute: 81},
	"aura_lea":       {BeatsPerMinute: 80},
	"saints_march":   {BeatsPerMinute: 160},
}

// FindHouseTune tells whether the band knows a tune, and how it plays it.
func FindHouseTune(arrangementKey string) (HouseTune, bool) {
	tune, isKnown := houseTunes[arrangementKey]
	return tune, isKnown
}

// ArrangementKeys are the keys of every tune, in alphabetical order.
func ArrangementKeys() []string { return slices.Sorted(maps.Keys(houseTunes)) }
