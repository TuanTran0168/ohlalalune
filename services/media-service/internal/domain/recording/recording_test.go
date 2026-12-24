package recording

import (
	"testing"
	"time"
)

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
