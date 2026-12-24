package kafka

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
)

func TestDecodePreparation(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/media-event.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	answer, err := decodePreparation(body)
	if err != nil || answer.Failure != "" || answer.Published.Kind != recording.Video || answer.Published.Duration != 245*time.Second || answer.Published.PlayableKey == "" {
		t.Fatalf("%+v, %v", answer, err)
	}
	for name, change := range map[string][2]string{
		"unknown outcome":          {`"ready"`, `"perhaps"`},
		"failure without a reason": {`"ready"`, `"failed"`},
		"unknown kind":             {`"video"`, `"smell"`},
		"no length":                {`245000`, `0`},
		"no recording":             {`"recordingId": "0194`, `"recordingId": "x194`},
	} {
		if _, err := decodePreparation([]byte(strings.Replace(string(body), change[0], change[1], 1))); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}
