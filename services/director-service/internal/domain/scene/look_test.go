package scene

import (
	"errors"
	"testing"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const seed = 42

func compiled(t *testing.T, sceneryKey string, look Look) show.Scene {
	t.Helper()
	scene, err := Compile(sceneryKey, seed, evening, look)
	if err != nil {
		t.Fatal(err)
	}
	return scene
}

func TestADecisionLeavesTheRestOfTheEveningAlone(t *testing.T) {
	for _, key := range Keys() {
		usual, changed := compiled(t, key, Look{}), compiled(t, key, Look{Band: "piano_solo", Costume: "linen_casual", Flower: "lavender"})
		if changed.BandKey != "piano_solo" || changed.CostumeKey != "linen_casual" || changed.FlowerKey != "lavender" {
			t.Errorf("%s ignores the look: %+v", key, changed)
		}
		changed.BandKey, changed.CostumeKey, changed.FlowerKey = usual.BandKey, usual.CostumeKey, usual.FlowerKey
		if changed != usual {
			t.Errorf("%s changed more than was decided:\n%+v\n%+v", key, usual, changed)
		}
	}
}

func TestRainFallsOnlyWhereThereIsASky(t *testing.T) {
	rooftop, cellar := compiled(t, "moon_ring_rooftop", Look{Weather: rain}), compiled(t, "jazz_cellar", Look{Weather: rain})
	if rooftop.WeatherKind != rain || rooftop.WeatherIntensity <= 0 || rooftop.AmbienceKey != soundOfRain {
		t.Errorf("no rain on the rooftop: %+v", rooftop)
	}
	if usual := compiled(t, "jazz_cellar", Look{}); cellar != usual {
		t.Errorf("it rains in the cellar: %+v", cellar)
	}
}

func TestADryRooftopDoesNotSoundLikeRain(t *testing.T) {
	if dry := compiled(t, "rainy_rooftop", Look{Weather: "clear"}); dry.WeatherKind != "clear" || dry.WeatherIntensity != 0 || dry.AmbienceKey == soundOfRain {
		t.Errorf("still raining: %+v", dry)
	}
}

func TestUnknownLooksAreRefused(t *testing.T) {
	for _, look := range []Look{{Band: "orchestra"}, {Costume: "armour"}, {Weather: "hail"}, {Flower: "cactus"}} {
		if err := look.Check(); !errors.Is(err, ErrUnknownLook) {
			t.Errorf("%+v: %v", look, err)
		}
	}
	if err := (Look{}).Check(); err != nil {
		t.Errorf("nothing has to be decided: %v", err)
	}
}
