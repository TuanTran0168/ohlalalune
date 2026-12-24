// Package recording says what may be played in the lounge.
package recording

import "time"

type Kind string

const (
	Audio Kind = "audio"
	Video Kind = "video"
)

// Refusal is an answer, not a failure: trying the same file again cannot help.
type Refusal string

const (
	Accepted Refusal = ""
	Missing  Refusal = "missing"
	NotMedia Refusal = "not_media"
	NoSound  Refusal = "no_sound"
	TooShort Refusal = "too_short"
	TooLong  Refusal = "too_long"
	Broken   Refusal = "broken"
)

const (
	// MaximumBytes is what one song may weigh before it is made smaller.
	MaximumBytes = 1 << 30
	// Shortest is the shortest song a programme accepts.
	Shortest = 10 * time.Second
	Longest  = 20 * time.Minute
)

// Contents is what a file really holds, whatever its name says.
type Contents struct {
	HasSound   bool
	HasPicture bool // the cover of an album is no picture
	Duration   time.Duration
}

func (contents Contents) Judge() (Kind, Refusal) {
	switch {
	case !contents.HasSound && !contents.HasPicture:
		return "", NotMedia
	case !contents.HasSound:
		return "", NoSound
	case contents.Duration < Shortest:
		return "", TooShort
	case contents.Duration > Longest:
		return "", TooLong
	case contents.HasPicture:
		return Video, Accepted
	default:
		return Audio, Accepted
	}
}
