package show

// usualTempos are in beats per minute, for songs whose own tempo nobody knows: a
// recording or a video does not tell.
var usualTempos = map[Genre]int{
	GenreBallad:    72,
	GenreBolero:    88,
	GenreJazz:      120,
	GenreBossaNova: 124,
	GenreWaltz:     96,
	GenreSlowRock:  66,
	GenreAcoustic:  92,
	GenreFolk:      84,
}

const usualTempo = 80

// Tempo is never 0, because everybody on stage moves with the beat.
func (performance Performance) Tempo() int {
	if performance.BeatsPerMinute > 0 {
		return performance.BeatsPerMinute
	}
	if tempo, isKnown := usualTempos[performance.Genre]; isKnown {
		return tempo
	}
	return usualTempo
}
