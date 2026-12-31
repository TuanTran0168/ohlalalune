package show

import (
	"fmt"
	"maps"
	"math"
	"slices"
)

// HouseTune is a tune that the band in the browser knows by heart.
type HouseTune struct {
	BeatsPerMinute int
	Genre          Genre
}

// Tempo is how fast a person wants a tune, next to how it was written.
type Tempo string

const (
	TempoAsWritten Tempo = ""
	TempoSlower    Tempo = "slower"
	TempoFaster    Tempo = "faster"
)

// tempoShares stay close enough to 1 that every tune is still itself.
var tempoShares = map[Tempo]float64{TempoAsWritten: 1, TempoSlower: 0.86, TempoFaster: 1.14}

// At is how many beats a minute has at this tempo.
func (tune HouseTune) At(tempo Tempo) (int, error) {
	share, isKnown := tempoShares[tempo]
	if !isKnown {
		return 0, fmt.Errorf("the band does not know the tempo %q", tempo)
	}
	return int(math.Round(float64(tune.BeatsPerMinute) * share)), nil
}

// GenreOr lets a person choose another kind of music than the band would say.
func (tune HouseTune) GenreOr(chosen Genre) Genre {
	if chosen != "" {
		return chosen
	}
	return tune.Genre
}

// houseTunes are all of them, by arrangement key. A new one is one entry here,
// its key in the contracts and its notes in the lounge.
var houseTunes = map[string]HouseTune{
	// Written for this project.
	"rain_waltz":     {BeatsPerMinute: 96, Genre: GenreWaltz},
	"moon_bolero":    {BeatsPerMinute: 90, Genre: GenreBolero},
	"late_ballad":    {BeatsPerMinute: 68, Genre: GenreBallad},
	"pine_slow_rock": {BeatsPerMinute: 66, Genre: GenreSlowRock},
	"porch_bossa":    {BeatsPerMinute: 124, Genre: GenreBossaNova},
	"cellar_swing":   {BeatsPerMinute: 132, Genre: GenreJazz},
	// So old that they belong to everybody, see music-rights.md.
	"greensleeves":   {BeatsPerMinute: 126, Genre: GenreFolk},
	"auld_lang_syne": {BeatsPerMinute: 96, Genre: GenreFolk},
	"amazing_grace":  {BeatsPerMinute: 81, Genre: GenreFolk},
	"aura_lea":       {BeatsPerMinute: 80, Genre: GenreBallad},
	"saints_march":   {BeatsPerMinute: 160, Genre: GenreJazz},
}

// FindHouseTune tells whether the band knows a tune, and how it plays it.
func FindHouseTune(arrangementKey string) (HouseTune, bool) {
	tune, isKnown := houseTunes[arrangementKey]
	return tune, isKnown
}

// ArrangementKeys are the keys of every tune, in alphabetical order.
func ArrangementKeys() []string { return slices.Sorted(maps.Keys(houseTunes)) }
