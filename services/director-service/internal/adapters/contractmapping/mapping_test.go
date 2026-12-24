package contractmapping

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
)

// The Rust realtime service runs the same cases. Together they prove that both
// services answer "what is on stage right now" in the same way.
func TestTimelineResolutionMatchesTheSharedCases(t *testing.T) {
	paths, err := filepath.Glob("../../../../../contracts/fixtures/timeline/*.json")
	if err != nil || len(paths) == 0 {
		t.Fatalf("no shared cases found: %v", err)
	}
	for _, path := range paths {
		body, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		var document struct {
			Timeline contracts.Timeline `json:"timeline"`
			Cases    []struct {
				Name            string             `json:"name"`
				NowMilliseconds int64              `json:"nowMilliseconds"`
				Expected        contracts.StageCue `json:"expected"`
			} `json:"cases"`
		}
		if err := json.Unmarshal(body, &document); err != nil {
			t.Fatal(err)
		}
		timeline := ToTimeline(document.Timeline)
		if back := Timeline(timeline); !reflect.DeepEqual(back, document.Timeline) {
			t.Errorf("%s: the timeline changed on its way through the domain", path)
		}
		for _, testCase := range document.Cases {
			t.Run(filepath.Base(path)+"/"+testCase.Name, func(t *testing.T) {
				got := Cue(timeline.Resolve(time.UnixMilli(testCase.NowMilliseconds)))
				if !reflect.DeepEqual(got, testCase.Expected) {
					gotText, _ := json.Marshal(got)
					expectedText, _ := json.Marshal(testCase.Expected)
					t.Errorf("\ngot      %s\nexpected %s", gotText, expectedText)
				}
			})
		}
	}
}
