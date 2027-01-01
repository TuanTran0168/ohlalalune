package show

import "hash/fnv"

// wardrobes say what one wears to which music. The keys are those of
// contracts/stage-looks.json.
var wardrobes = map[Genre][]string{
	GenreBallad:    {"midnight_gown", "pearl_silk", "blush_lace_ao_dai", "champagne_gown"},
	GenreBolero:    {"violet_velvet_ao_dai", "crimson_ao_dai", "teal_velvet", "ivory_ao_dai"},
	GenreJazz:      {"emerald_gown", "midnight_gown", "teal_velvet", "champagne_gown"},
	GenreBossaNova: {"linen_casual", "pearl_silk", "emerald_gown"},
	GenreWaltz:     {"champagne_gown", "emerald_gown", "pearl_silk"},
	GenreSlowRock:  {"tan_leather", "midnight_gown"},
	GenreAcoustic:  {"linen_casual", "tan_leather", "blush_lace_ao_dai"},
	GenreFolk:      {"ivory_ao_dai", "jade_brocade_ao_dai", "crimson_ao_dai"},
}

// DressForSong chooses clothes that suit the music. A song always gets the same
// ones, wherever it is sung. It is empty for music that nobody named: then the
// singer wears what belongs to the evening.
func (performance Performance) DressForSong() string {
	suitable := wardrobes[performance.KindOfMusic()]
	if len(suitable) == 0 {
		return ""
	}
	name := fnv.New32a()
	_, _ = name.Write([]byte(performance.Title)) // a hash never fails
	return suitable[name.Sum32()%uint32(len(suitable))]
}
