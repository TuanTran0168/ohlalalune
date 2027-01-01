package show

import (
	"errors"
	"hash/fnv"
	"slices"
)

// Singer is one of the fictional performers of the house. The keys are those of
// contracts/singers.json.
type Singer string

const (
	SingerWoman      Singer = "woman"
	SingerWomanBob   Singer = "woman_bob"
	SingerWomanBraid Singer = "woman_braid"
	SingerWomanCurly Singer = "woman_curly"
	SingerMan        Singer = "man"
	SingerManCurly   Singer = "man_curly"
	SingerManGlasses Singer = "man_glasses"
	SingerManBun     Singer = "man_bun"
	SingerManSilver  Singer = "man_silver"
)

// Singers are all of them, in the order in which they are offered.
var Singers = []Singer{
	SingerWoman, SingerWomanBob, SingerWomanBraid, SingerWomanCurly,
	SingerMan, SingerManCurly, SingerManGlasses, SingerManBun, SingerManSilver,
}

// repertoires say whose voice suits which music.
var repertoires = map[Genre][]Singer{
	GenreBallad:    {SingerWoman, SingerManGlasses, SingerWomanBob, SingerManCurly},
	GenreBolero:    {SingerWoman, SingerMan, SingerWomanBraid, SingerManSilver},
	GenreJazz:      {SingerWomanCurly, SingerManSilver, SingerWomanBob, SingerMan},
	GenreBossaNova: {SingerWomanBob, SingerManCurly, SingerWomanCurly, SingerManGlasses},
	GenreWaltz:     {SingerWoman, SingerMan, SingerManSilver, SingerWomanBraid},
	GenreSlowRock:  {SingerManBun, SingerWomanCurly, SingerManCurly, SingerWomanBob},
	GenreAcoustic:  {SingerManGlasses, SingerWomanBraid, SingerManBun, SingerManCurly},
	GenreFolk:      {SingerWomanBraid, SingerManBun, SingerWoman, SingerManSilver},
}

var ErrUnknownSinger = errors.New("nobody of that name sings here")

// CastSinger accepts the choice of a person, or else chooses a voice that suits
// the song. A song always gets the same one, wherever it is sung.
func (performance Performance) CastSinger() (Singer, error) {
	if performance.Singer != "" {
		if !slices.Contains(Singers, performance.Singer) {
			return "", ErrUnknownSinger
		}
		return performance.Singer, nil
	}
	suitable := repertoires[performance.Genre]
	if len(suitable) == 0 {
		suitable = Singers
	}
	name := fnv.New32a()
	_, _ = name.Write([]byte(performance.Title)) // a hash never fails
	return suitable[name.Sum32()%uint32(len(suitable))], nil
}

// CastSingers decides who stands on stage in every segment, and in which clothes.
// Between two songs it is already the singer of the next one, so nobody changes
// place or clothes while singing. After the last song its singer stays to say
// goodbye.
func CastSingers(segments []Segment, performances map[string]Performance) {
	next, costume := SingerWoman, ""
	for index := len(segments) - 1; index >= 0; index-- {
		if segments[index].Kind == SegmentSong {
			last := performances[segments[index].PerformanceID]
			next, costume = last.singer(), last.Costume
			break
		}
	}
	for index := len(segments) - 1; index >= 0; index-- {
		if segments[index].Kind == SegmentSong {
			performance := performances[segments[index].PerformanceID]
			next, costume = performance.singer(), performance.Costume
		}
		segments[index].Singer, segments[index].Costume = next, costume
	}
}

// singer answers for songs stored before the house had two singers.
func (performance Performance) singer() Singer {
	if performance.Singer == "" {
		return SingerWoman
	}
	return performance.Singer
}
