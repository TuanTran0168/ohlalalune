package show

import (
	"fmt"
	"slices"
	"testing"
	"time"
)

func TestASongIsAlwaysSungInTheSameClothes(t *testing.T) {
	for _, genre := range Genres {
		worn := map[string]bool{}
		for song := range 200 {
			performance := Performance{Title: fmt.Sprintf("song %d", song), Genre: genre}
			costume := performance.DressForSong()
			if costume != performance.DressForSong() || !slices.Contains(wardrobes[genre], costume) {
				t.Fatalf("%s is sung in %q", genre, costume)
			}
			worn[costume] = true
		}
		if len(worn) != len(wardrobes[genre]) || len(worn) < 2 {
			t.Errorf("%s: %v of %v are worn", genre, worn, wardrobes[genre])
		}
	}
	if costume := (Performance{Title: "somebody pasted a link"}).DressForSong(); costume != "" {
		t.Errorf("nobody knows what kind of music this is, and yet it is sung in %q", costume)
	}
	if costume := (Performance{Title: "a tune of the house", Source: Source{ArrangementKey: "greensleeves"}}).DressForSong(); !slices.Contains(wardrobes[GenreFolk], costume) {
		t.Errorf("a tune of the house is sung in %q", costume)
	}
}

func TestClothesAreChangedBetweenTwoSongs(t *testing.T) {
	timeline := evening()
	first, second := timeline.Performances["first"], song("default", 180*time.Second)
	first.Costume, second.Costume = "ivory_ao_dai", "tan_leather"
	timeline.Performances["first"], timeline.Performances["default"] = first, second
	CastSingers(timeline.Segments, timeline.Performances)
	worn := make([]string, len(timeline.Segments))
	for index, segment := range timeline.Segments {
		worn[index] = segment.Costume
	}
	if expected := []string{"ivory_ao_dai", "ivory_ao_dai", "tan_leather", "tan_leather", "tan_leather"}; !slices.Equal(worn, expected) {
		t.Errorf("got %v, expected %v", worn, expected)
	}
}
