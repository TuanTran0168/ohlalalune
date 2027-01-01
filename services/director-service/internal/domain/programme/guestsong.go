package programme

import (
	"fmt"
	"strings"
	"unicode"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	guestSongMood = scene.MoodWarm
	ellipsis      = "…"
)

// CompileGuestSong lights a song that a guest found somewhere else, as if the staff
// had chosen it. Its words come from a stranger, so they are cut to size first.
func CompileGuestSong(song show.Performance) (show.Performance, error) {
	song.Title, song.Artist = onOneLine(song.Title), onOneLine(song.Artist)
	compiled, err := compilePerformance(PlannedPerformance{Mood: guestSongMood, Performance: song})
	if err != nil {
		return show.Performance{}, fmt.Errorf("%w: %w", ErrInvalidDraft, err)
	}
	return compiled, nil
}

func onOneLine(text string) string {
	printable := strings.Map(func(character rune) rune {
		if unicode.IsSpace(character) {
			return ' '
		}
		if !unicode.IsPrint(character) {
			return -1
		}
		return character
	}, text)
	characters := []rune(strings.Join(strings.Fields(printable), " "))
	if len(characters) > longestTitle {
		return string(characters[:longestTitle-1]) + ellipsis
	}
	return string(characters)
}
