package show

import "errors"

// Singer is one of the fictional performers of the house.
type Singer string

const (
	SingerWoman Singer = "woman"
	SingerMan   Singer = "man"
)

var ErrUnknownSinger = errors.New("the singer is not one of woman, man")

// ParseSinger reads the choice of a programme. Most evenings do not choose.
func ParseSinger(text string) (Singer, error) {
	switch singer := Singer(text); singer {
	case "":
		return SingerWoman, nil
	case SingerWoman, SingerMan:
		return singer, nil
	default:
		return "", ErrUnknownSinger
	}
}

// CastSingers decides who stands on stage in every segment. Between two songs it
// is already the singer of the next one, so nobody changes place while singing.
// After the last song its singer stays to say goodbye.
func CastSingers(segments []Segment, performances map[string]Performance) {
	last := SingerWoman
	for index := len(segments) - 1; index >= 0; index-- {
		if segments[index].Kind == SegmentSong {
			last = performances[segments[index].PerformanceID].singer()
			break
		}
	}
	next := last
	for index := len(segments) - 1; index >= 0; index-- {
		if segments[index].Kind == SegmentSong {
			next = performances[segments[index].PerformanceID].singer()
		}
		segments[index].Singer = next
	}
}

// singer answers for songs stored before the house had two singers.
func (performance Performance) singer() Singer {
	if performance.Singer == "" {
		return SingerWoman
	}
	return performance.Singer
}
