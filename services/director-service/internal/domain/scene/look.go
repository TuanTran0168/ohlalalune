package scene

import (
	"errors"
	"fmt"
	"slices"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// Look is what a person decided about the stage. What is empty is left to the
// scenery and the seed. The keys are those of contracts/stage-looks.json.
type Look struct {
	Band    string
	Costume string
	Weather string
	Flower  string
}

var ErrUnknownLook = errors.New("unknown look of the stage")

var (
	Bands    = []string{"lounge", "acoustic", "full", "piano_solo", "jazz_trio", "guitar_duo", "modern", "brass", "strings", "hillside", "folk", "cafe", "salon"}
	Costumes = []string{"ivory_ao_dai", "crimson_ao_dai", "midnight_gown", "emerald_gown", "champagne_gown", "linen_casual", "blush_lace_ao_dai", "violet_velvet_ao_dai", "jade_brocade_ao_dai", "pearl_silk", "teal_velvet", "tan_leather"}
	Flowers  = []string{"white_lotus", "red_rose", "yellow_daisy", "lavender"}
	Weathers = []Weather{
		{Kind: "clear"},
		{Kind: "smoke", minimum: 0.2, maximum: 0.45},
		{Kind: "mist", NeedsSky: true, minimum: 0.3, maximum: 0.6},
		{Kind: rain, NeedsSky: true, minimum: 0.4, maximum: 0.7},
		{Kind: "fireflies", NeedsSky: true, minimum: 0.3, maximum: 0.6},
		{Kind: "petals", NeedsSky: true, minimum: 0.3, maximum: 0.5},
	}
)

const (
	rain         = "rain"
	soundOfRain  = "city_rain"
	soundOfNight = "night_street"
)

// Weather is one kind that a person can ask for, and how strong it may be.
type Weather struct {
	Kind string
	// NeedsSky keeps it out of a cellar or a hall.
	NeedsSky         bool
	minimum, maximum float64
}

// Check names the first thing that the lounge cannot show.
func (look Look) Check() error {
	choices := []struct {
		chosen string
		known  []string
	}{{look.Band, Bands}, {look.Costume, Costumes}, {look.Flower, Flowers}}
	for _, choice := range choices {
		if choice.chosen != "" && !slices.Contains(choice.known, choice.chosen) {
			return fmt.Errorf("%w: %q", ErrUnknownLook, choice.chosen)
		}
	}
	if _, isKnown := findWeather(look.Weather); look.Weather != "" && !isKnown {
		return fmt.Errorf("%w: %q", ErrUnknownLook, look.Weather)
	}
	return nil
}

func findWeather(kind string) (Weather, bool) {
	index := slices.IndexFunc(Weathers, func(weather Weather) bool { return weather.Kind == kind })
	if index < 0 {
		return Weather{}, false
	}
	return Weathers[index], true
}

// applyTo changes only what was decided. `strength` is from 0 to 1. A place
// without a sky keeps its own air: a room may visit both a cellar and a rooftop.
func (look Look) applyTo(scene *show.Scene, isOutdoor bool, strength float64) {
	replace(&scene.BandKey, look.Band)
	replace(&scene.CostumeKey, look.Costume)
	replace(&scene.FlowerKey, look.Flower)
	weather, isKnown := findWeather(look.Weather)
	if !isKnown || weather.NeedsSky && !isOutdoor {
		return
	}
	scene.WeatherKind = weather.Kind
	scene.WeatherIntensity = round(weather.minimum + strength*(weather.maximum-weather.minimum))
	// The room must sound like what it shows.
	if weather.Kind == rain {
		scene.AmbienceKey = soundOfRain
	} else if scene.AmbienceKey == soundOfRain {
		scene.AmbienceKey = soundOfNight
	}
}

func replace(value *string, chosen string) {
	if chosen != "" {
		*value = chosen
	}
}
