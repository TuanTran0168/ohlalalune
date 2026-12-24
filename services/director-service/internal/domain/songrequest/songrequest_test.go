package songrequest

import (
	"testing"
	"time"
)

func TestChoose(t *testing.T) {
	early, late := time.Unix(100, 0), time.Unix(200, 0)
	tallies := []Tally{{"late", 3, late}, {"early", 3, early}, {"rare", 1, early}, {"sung", 9, early}}
	excluded := func(id string) bool { return id == "sung" }
	if winner, chosen := Choose(tallies, excluded); !chosen || winner != "early" {
		t.Errorf("winner %q", winner)
	}
	if _, chosen := Choose(nil, excluded); chosen {
		t.Error("nobody asked, so nothing may be chosen")
	}
	if len(tallies) != 4 {
		t.Error("the input must not change")
	}
}
