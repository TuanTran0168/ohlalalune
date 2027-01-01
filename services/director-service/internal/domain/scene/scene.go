// Package scene turns a scenery, a seed and a date into the exact look of one
// evening. The same input always gives the same evening.
package scene

import (
	"errors"
	"fmt"
	"hash/fnv"
	"math"
	"math/rand/v2"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

var ErrUnknownScenery = errors.New("unknown scenery")

type weatherChoice struct {
	kind             string
	minimum, maximum float64
}

// profile is the range within which one scenery may vary between evenings.
type profile struct {
	isOutdoor    bool
	weathers     []weatherChoice
	costumes     []string
	flowers      []string
	ambiences    []string
	accentColors []string
}

var profiles = map[string]profile{
	"velvet_room": {
		weathers:     []weatherChoice{{"smoke", 0.15, 0.4}, {"clear", 0, 0}},
		costumes:     []string{"crimson_ao_dai", "midnight_gown", "ivory_ao_dai", "violet_velvet_ao_dai", "teal_velvet"},
		flowers:      []string{"red_rose", "white_lotus"},
		ambiences:    []string{"murmuring_guests"},
		accentColors: []string{"#e8a96b", "#d98a5b", "#f0c088"},
	},
	"moonlit_wharf": {
		isOutdoor:    true,
		weathers:     []weatherChoice{{"mist", 0.2, 0.5}, {"fireflies", 0.3, 0.7}, {"clear", 0, 0}},
		costumes:     []string{"ivory_ao_dai", "emerald_gown", "blush_lace_ao_dai", "pearl_silk"},
		flowers:      []string{"white_lotus", "lavender"},
		ambiences:    []string{"river_night"},
		accentColors: []string{"#ffd9a0", "#f5e3b8", "#bcd6ff"},
	},
	"pine_hill": {
		isOutdoor:    true,
		weathers:     []weatherChoice{{"mist", 0.4, 0.8}, {"fireflies", 0.2, 0.5}},
		costumes:     []string{"emerald_gown", "ivory_ao_dai", "tan_leather"},
		flowers:      []string{"yellow_daisy", "lavender"},
		ambiences:    []string{"pine_wind"},
		accentColors: []string{"#ffcf8a", "#e9b872"},
	},
	"rainy_rooftop": {
		isOutdoor:    true,
		weathers:     []weatherChoice{{"rain", 0.3, 0.8}},
		costumes:     []string{"midnight_gown", "crimson_ao_dai", "tan_leather", "pearl_silk"},
		flowers:      []string{"red_rose", "lavender"},
		ambiences:    []string{"city_rain"},
		accentColors: []string{"#ff9ec7", "#8fd3ff"},
	},
	"lantern_porch": {
		isOutdoor:    true,
		weathers:     []weatherChoice{{"petals", 0.2, 0.6}, {"clear", 0, 0}},
		costumes:     []string{"crimson_ao_dai", "ivory_ao_dai", "jade_brocade_ao_dai", "violet_velvet_ao_dai"},
		flowers:      []string{"yellow_daisy", "red_rose"},
		ambiences:    []string{"night_street"},
		accentColors: []string{"#ffb35c", "#ff8f5c"},
	},
	"jazz_cellar": {
		weathers:     []weatherChoice{{"smoke", 0.3, 0.6}},
		costumes:     []string{"midnight_gown", "emerald_gown", "teal_velvet", "tan_leather"},
		flowers:      []string{"red_rose"},
		ambiences:    []string{"bar_counter"},
		accentColors: []string{"#7fb2ff", "#c9a2ff", "#f2b36b"},
	},
	"sunset_terrace": {
		isOutdoor:    true,
		weathers:     []weatherChoice{{"clear", 0, 0}, {"fireflies", 0.2, 0.5}},
		costumes:     []string{"linen_casual", "champagne_gown", "ivory_ao_dai", "pearl_silk"},
		flowers:      []string{"white_lotus", "yellow_daisy"},
		ambiences:    []string{"pine_wind"},
		accentColors: []string{"#ffb36b", "#ff9a7a", "#ffcf8a"},
	},
	"cloud_garden": {
		isOutdoor:    true,
		weathers:     []weatherChoice{{"mist", 0.2, 0.5}, {"petals", 0.2, 0.4}, {"clear", 0, 0}},
		costumes:     []string{"linen_casual", "ivory_ao_dai", "blush_lace_ao_dai"},
		flowers:      []string{"lavender", "yellow_daisy", "white_lotus"},
		ambiences:    []string{"pine_wind"},
		accentColors: []string{"#fff0c9", "#cfe6ff"},
	},
	"moon_ring_rooftop": {
		isOutdoor:    true,
		weathers:     []weatherChoice{{"smoke", 0.15, 0.35}, {"clear", 0, 0}},
		costumes:     []string{"champagne_gown", "midnight_gown", "linen_casual", "pearl_silk"},
		flowers:      []string{"white_lotus", "red_rose"},
		ambiences:    []string{"night_street"},
		accentColors: []string{"#ffd9a0", "#ffe9c4", "#9fc4ff"},
	},
	"neon_club": {
		weathers:     []weatherChoice{{"smoke", 0.3, 0.6}},
		costumes:     []string{"midnight_gown", "champagne_gown", "tan_leather", "pearl_silk"},
		flowers:      []string{"red_rose", "lavender"},
		ambiences:    []string{"bar_counter"},
		accentColors: []string{"#b18cff", "#6fb7ff", "#ff7fc8"},
	},
	"golden_hall": {
		weathers:     []weatherChoice{{"smoke", 0.1, 0.3}, {"clear", 0, 0}},
		costumes:     []string{"champagne_gown", "crimson_ao_dai", "emerald_gown", "violet_velvet_ao_dai", "teal_velvet", "jade_brocade_ao_dai"},
		flowers:      []string{"red_rose", "white_lotus"},
		ambiences:    []string{"murmuring_guests"},
		accentColors: []string{"#ffc670", "#f0a85a"},
	},
	"valley_dome": {
		isOutdoor:    true,
		weathers:     []weatherChoice{{"mist", 0.2, 0.5}, {"fireflies", 0.2, 0.5}, {"clear", 0, 0}},
		costumes:     []string{"champagne_gown", "ivory_ao_dai", "linen_casual", "blush_lace_ao_dai"},
		flowers:      []string{"lavender", "white_lotus"},
		ambiences:    []string{"pine_wind"},
		accentColors: []string{"#ffd6b0", "#e3c6ff", "#ffe9c4"},
	},
	"beach_evening": {
		isOutdoor:    true,
		weathers:     []weatherChoice{{"clear", 0, 0}, {"petals", 0.2, 0.4}},
		costumes:     []string{"linen_casual", "emerald_gown", "ivory_ao_dai", "pearl_silk"},
		flowers:      []string{"yellow_daisy", "white_lotus"},
		ambiences:    []string{"sea_waves"},
		accentColors: []string{"#ffb87a", "#ffd08a", "#8fd8e0"},
	},
}

const (
	lowestMoon  = 0.35
	highestMoon = 0.85
	// maximumCrowdSeed stays far inside what JavaScript numbers hold exactly.
	maximumCrowdSeed = 1 << 31
)

// Compile draws every lot, also those that the look replaces: one decision must
// not change the rest of the evening.
func Compile(sceneryKey string, seed int64, evening time.Time, look Look) (show.Scene, error) {
	chosen, known := profiles[sceneryKey]
	if !known {
		return show.Scene{}, fmt.Errorf("%w: %q", ErrUnknownScenery, sceneryKey)
	}
	random := rand.New(rand.NewPCG(uint64(seed), hash(sceneryKey)))
	weather := pick(random, chosen.weathers)
	strength := random.Float64()
	compiled := show.Scene{
		WeatherKind:      weather.kind,
		WeatherIntensity: round(weather.minimum + strength*(weather.maximum-weather.minimum)),
		MoonPhase:        round(MoonPhase(evening)),
		MoonAltitude:     round(lowestMoon + random.Float64()*(highestMoon-lowestMoon)),
		CostumeKey:       pick(random, chosen.costumes),
		FlowerKey:        pick(random, chosen.flowers),
		AmbienceKey:      pick(random, chosen.ambiences),
		AccentColor:      pick(random, chosen.accentColors),
		CrowdSeed:        random.Int64N(maximumCrowdSeed),
	}
	look.applyTo(&compiled, chosen.isOutdoor, strength)
	return compiled, nil
}

// IsOutdoor tells whether there is a sky above a scenery.
func IsOutdoor(sceneryKey string) bool { return profiles[sceneryKey].isOutdoor }

// Keys lists every scenery in a stable order.
func Keys() []string {
	keys := make([]string, 0, len(profiles))
	for key := range profiles {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return keys
}

var knownNewMoon = time.Date(2000, 1, 6, 18, 14, 0, 0, time.UTC)

const synodicMonth = 29.530588853 * 24 * float64(time.Hour)

// MoonPhase is 0 at the new moon and 0.5 at the full moon.
func MoonPhase(at time.Time) float64 {
	phase := math.Mod(float64(at.Sub(knownNewMoon))/synodicMonth, 1)
	if phase < 0 {
		phase++
	}
	return phase
}

// NextPhase is when the moon reaches this phase for the first time after a moment.
func NextPhase(after time.Time, phase float64) time.Time {
	ahead := math.Mod(phase-MoonPhase(after)+1, 1)
	return after.Add(time.Duration(ahead * synodicMonth))
}

func pick[Value any](random *rand.Rand, values []Value) Value {
	return values[random.IntN(len(values))]
}

const decimals = 1000

func round(value float64) float64 { return math.Round(value*decimals) / decimals }

func hash(text string) uint64 {
	hasher := fnv.New64a()
	_, _ = hasher.Write([]byte(text))
	return hasher.Sum64()
}
