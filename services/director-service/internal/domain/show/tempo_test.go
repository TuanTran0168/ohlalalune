package show

import "testing"

func TestEverySongHasABeat(t *testing.T) {
	if got := (Performance{BeatsPerMinute: 101, Genre: GenreJazz}).Tempo(); got != 101 {
		t.Errorf("the tempo of the song itself was not kept: %d", got)
	}
	for _, genre := range append([]Genre{""}, Genres...) {
		if got := (Performance{Genre: genre}).Tempo(); got < 30 || got > 240 {
			t.Errorf("%q has %d beats per minute, which the contracts do not allow", genre, got)
		}
	}
	for _, genre := range Genres {
		if usualTempos[genre] == 0 {
			t.Errorf("%q has no tempo of its own", genre)
		}
	}
}
