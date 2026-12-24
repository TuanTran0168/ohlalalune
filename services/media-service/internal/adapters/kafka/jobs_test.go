package kafka

import (
	"os"
	"strings"
	"testing"
	"time"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/domain/recording"
)

func TestJobsAreReadAsTheContractSays(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/media-command.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	job, err := decodeJob(body)
	if err != nil || job.OriginalKey == "" || !job.ExpiresAt.Equal(time.UnixMilli(1_800_109_800_000)) {
		t.Errorf("%+v, %v", job, err)
	}
	// It becomes part of a file name, so it must not lead anywhere else.
	if _, err := decodeJob([]byte(strings.ReplaceAll(string(body), "0194a1f0-0000-7000-8000-0000000000c1", "../other"))); err == nil {
		t.Error("a path was accepted as an identifier")
	}
}

func TestResultsBecomeEvents(t *testing.T) {
	refused := eventOf(application.Result{RecordingID: "song", ExpiresAt: time.UnixMilli(9), Kind: recording.Audio, Refusal: recording.TooLong})
	if refused != (contracts.MediaEvent{RecordingID: "song", ExpiresAtMilliseconds: 9, Outcome: contracts.MediaFailed, FailureReason: "too_long"}) {
		t.Errorf("%+v", refused)
	}
	ready := eventOf(application.Result{RecordingID: "song", Kind: recording.Audio, Duration: time.Minute, Bytes: 5, PlayableKey: "song.m4a", VoiceTrackKey: "song.json"})
	if ready.Outcome != contracts.MediaReady || ready.DurationMilliseconds != 60_000 || ready.PlayableKey != "song.m4a" {
		t.Errorf("%+v", ready)
	}
}
