package scene

import (
	"math"
	"testing"
	"time"
)

var evening = time.Date(2027, 1, 22, 13, 30, 0, 0, time.UTC)

func TestTheSameInputGivesTheSameEvening(t *testing.T) {
	looks := map[any]bool{}
	for _, key := range Keys() {
		first, err := Compile(key, 42, evening, Look{})
		if err != nil {
			t.Fatal(err)
		}
		if second, _ := Compile(key, 42, evening, Look{}); first != second {
			t.Errorf("%s is not deterministic", key)
		}
		for seed := range int64(20) {
			other, _ := Compile(key, seed, evening, Look{})
			looks[other] = true
		}
	}
	if len(looks) < 100 {
		t.Errorf("only %d different evenings out of 120", len(looks))
	}
	if _, err := Compile("moon_base", 1, evening, Look{}); err == nil {
		t.Error("an unknown scenery must be refused")
	}
}

func TestMoonPhase(t *testing.T) {
	// 22 January 2027 is a full moon and 7 January 2027 a new moon.
	if phase := MoonPhase(evening); math.Abs(phase-0.5) > 0.03 {
		t.Errorf("full moon: %v", phase)
	}
	if phase := MoonPhase(time.Date(2027, 1, 7, 20, 0, 0, 0, time.UTC)); math.Min(phase, 1-phase) > 0.03 {
		t.Errorf("new moon: %v", phase)
	}
}

func TestLightingNeverFlashesTooFast(t *testing.T) {
	for tempo := 30; tempo <= 240; tempo++ {
		cues, err := ComposeLighting(MoodLively, tempo, 4*time.Minute)
		if err != nil || len(cues) == 0 || cues[0].At != 0 {
			t.Fatalf("tempo %d: %v, %v", tempo, cues, err)
		}
		if cues[0].Pulse < ShortestPulse {
			t.Fatalf("tempo %d pulses every %v", tempo, cues[0].Pulse)
		}
	}
}
