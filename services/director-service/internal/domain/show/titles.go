package show

import (
	"strings"
	"unicode"
)

// letters are plain ones, each followed by all the ways Vietnamese writes it.
var letters = []string{
	"aàáảãạăằắẳẵặâầấẩẫậ", "dđ", "eèéẻẽẹêềếểễệ", "iìíỉĩị", "oòóỏõọôồốổỗộơờớởỡợ", "uùúủũụưừứửữự", "yỳýỷỹỵ",
}

var plainLetters = func() map[rune]rune {
	plain := map[rune]rune{}
	for _, family := range letters {
		for _, written := range family {
			plain[written] = rune(family[0])
		}
	}
	return plain
}()

// shortestMatch keeps a song called "Em" from being like every other song.
const shortestMatch = 4

// AreTitlesAlike says whether a guest may mean the same song by both names.
func AreTitlesAlike(title, other string) bool {
	title, other = plainTitle(title), plainTitle(other)
	shorter, longer := title, other
	if len(other) < len(title) {
		shorter, longer = other, title
	}
	return len(shorter) >= shortestMatch && strings.Contains(" "+longer+" ", " "+shorter+" ")
}

// CompareTitles sorts names of songs without regard to accents.
func CompareTitles(one, other string) int {
	return strings.Compare(plainTitle(one), plainTitle(other))
}

// plainTitle leaves out accents, signs and capitals: names of songs are spelt in
// many ways, and an address has no accents at all.
func plainTitle(text string) string {
	var written strings.Builder
	for _, character := range strings.ToLower(text) {
		if plain, isKnown := plainLetters[character]; isKnown {
			character = plain
		}
		switch {
		case unicode.IsLetter(character) || unicode.IsDigit(character):
			written.WriteRune(character)
		case !unicode.Is(unicode.Mn, character): // an accent that stands on its own
			written.WriteRune(' ')
		}
	}
	return strings.Join(strings.Fields(written.String()), " ")
}
