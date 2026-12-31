package show

import (
	"errors"
	"slices"
)

// Genre is a kind of music. The keys are those of contracts/genres.json.
type Genre string

const (
	GenreBallad    Genre = "ballad"
	GenreBolero    Genre = "bolero"
	GenreJazz      Genre = "jazz"
	GenreBossaNova Genre = "bossa_nova"
	GenreWaltz     Genre = "waltz"
	GenreSlowRock  Genre = "slow_rock"
	GenreAcoustic  Genre = "acoustic"
	GenreFolk      Genre = "folk"
)

// Genres are all of them, in the order in which they are offered.
var Genres = []Genre{GenreBallad, GenreBolero, GenreJazz, GenreBossaNova, GenreWaltz, GenreSlowRock, GenreAcoustic, GenreFolk}

var ErrUnknownGenre = errors.New("nobody here knows this kind of music")

func (genre Genre) Check() error {
	if !slices.Contains(Genres, genre) {
		return ErrUnknownGenre
	}
	return nil
}
