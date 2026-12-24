package scene

import (
	"errors"
	"fmt"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

type Mood string

const (
	MoodWarm       Mood = "warm"
	MoodMelancholy Mood = "melancholy"
	MoodDreamy     Mood = "dreamy"
	MoodLively     Mood = "lively"
)

var ErrUnknownMood = errors.New("unknown mood")

type palette struct{ verse, chorus [2]string }

var palettes = map[Mood]palette{
	MoodWarm:       {verse: [2]string{"#ff9a5c", "#b3202e"}, chorus: [2]string{"#ffd9a0", "#d9482b"}},
	MoodMelancholy: {verse: [2]string{"#7fa6ff", "#2b3f8f"}, chorus: [2]string{"#b8a6ff", "#3f58c9"}},
	MoodDreamy:     {verse: [2]string{"#c9a2ff", "#355c9e"}, chorus: [2]string{"#ffc4e1", "#6a7be0"}},
	MoodLively:     {verse: [2]string{"#ffb35c", "#c9306b"}, chorus: [2]string{"#ffe07a", "#e0487a"}},
}

const (
	beatsPerSection = 64 // sixteen bars of four beats
	verseIntensity  = 0.55
	chorusIntensity = 0.9
	// ShortestPulse keeps the light under three flashes a second, the limit
	// commonly used to protect people with photosensitive epilepsy.
	ShortestPulse = 334 * time.Millisecond
	defaultTempo  = 80
)

// ComposeLighting alternates calm and bright sections that follow the tempo.
func ComposeLighting(mood Mood, beatsPerMinute int, duration time.Duration) ([]show.LightingCue, error) {
	colors, known := palettes[mood]
	if !known {
		return nil, fmt.Errorf("%w: %q", ErrUnknownMood, mood)
	}
	if beatsPerMinute <= 0 {
		beatsPerMinute = defaultTempo
	}
	beat := (time.Minute / time.Duration(beatsPerMinute)).Truncate(time.Millisecond)
	pulse := beat
	for pulse < ShortestPulse {
		pulse += beat
	}
	var cues []show.LightingCue
	for at := time.Duration(0); at < duration; at += beat * beatsPerSection {
		cue := show.LightingCue{At: at, Colors: colors.verse, Intensity: verseIntensity, Pulse: pulse}
		if len(cues)%2 == 1 {
			cue.Colors, cue.Intensity = colors.chorus, chorusIntensity
		}
		cues = append(cues, cue)
	}
	return cues, nil
}
