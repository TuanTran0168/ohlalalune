package voiceanalysis

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
)

func TestMeasure(t *testing.T) {
	var samples bytes.Buffer
	for _, amplitude := range []int16{0, 500, 1000} {
		for range samplesPerFrame {
			_ = binary.Write(&samples, binary.LittleEndian, amplitude)
		}
	}
	samples.WriteString("half a frame") // the end of a recording is rarely a whole frame
	if levels, err := measure(&samples); err != nil || !slices.Equal(levels, []int{0, 50, 100}) {
		t.Errorf("%v, %v", levels, err)
	}
	if _, err := measure(bytes.NewReader(make([]byte, 2*samplesPerFrame))); !errors.Is(err, ErrSilentRecording) {
		t.Errorf("silence: %v", err)
	}
}

func TestAnalyzeWithFFmpeg(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg is not installed")
	}
	directory := t.TempDir()
	recording := filepath.Join(directory, "tone.wav")
	if output, err := exec.CommandContext(t.Context(), "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=duration=1", recording).CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, output)
	}
	address, err := Analyzer{OutputDirectory: directory, PublicPath: "/media/voice"}.Analyze(t.Context(), recording)
	if err != nil {
		t.Fatal(err)
	}
	body, err := os.ReadFile(filepath.Join(directory, filepath.Base(address)))
	var track contracts.VoiceTrack
	if err != nil || json.Unmarshal(body, &track) != nil || len(track.Levels) < 19 {
		t.Errorf("%s, %v", body, err)
	}
}
