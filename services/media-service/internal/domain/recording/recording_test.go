package recording

import (
	"testing"
	"time"
)

func TestCompare(t *testing.T) {
	contents := Contents{HasSound: true, Duration: time.Minute}
	for converted, refusal := range map[time.Duration]Refusal{time.Minute: Accepted, 55 * time.Second: Accepted, 30 * time.Second: Broken, 3 * time.Second: TooShort} {
		if got := contents.Compare(converted); got != refusal {
			t.Errorf("%v: %q", converted, got)
		}
	}
}

func TestJudge(t *testing.T) {
	for name, testCase := range map[string]struct {
		contents Contents
		kind     Kind
		refusal  Refusal
	}{
		"a song":            {contents: Contents{HasSound: true, Duration: time.Minute}, kind: Audio},
		"a filmed song":     {contents: Contents{HasSound: true, HasPicture: true, Duration: Longest}, kind: Video},
		"a text file":       {refusal: NotMedia},
		"a silent film":     {contents: Contents{HasPicture: true, Duration: time.Minute}, refusal: NoSound},
		"a ring tone":       {contents: Contents{HasSound: true, Duration: Shortest - 1}, refusal: TooShort},
		"a whole evening":   {contents: Contents{HasSound: true, Duration: Longest + 1}, refusal: TooLong},
		"an unknown length": {contents: Contents{HasSound: true}, refusal: TooShort},
	} {
		if kind, refusal := testCase.contents.Judge(); kind != testCase.kind || refusal != testCase.refusal {
			t.Errorf("%s: %q, %q", name, kind, refusal)
		}
	}
}
