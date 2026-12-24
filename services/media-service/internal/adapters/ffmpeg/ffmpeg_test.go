package ffmpeg

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/domain/recording"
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
	if _, err := measure(bytes.NewReader(make([]byte, 2*samplesPerFrame))); !errors.Is(err, application.ErrSilent) {
		t.Errorf("silence: %v", err)
	}
}

func TestOnlyTheEndOfLongComplaintsIsKept(t *testing.T) {
	var ending ending
	for range 3 {
		_, _ = ending.Write(bytes.Repeat([]byte("x"), keptOutput-1))
	}
	_, _ = ending.Write([]byte("the end"))
	if len(ending.bytes) != keptOutput || !bytes.HasSuffix(ending.bytes, []byte("xthe end")) {
		t.Errorf("%d bytes", len(ending.bytes))
	}
}

// record makes a file with the real tool, so nobody else's music is needed.
func record(t *testing.T, name string, arguments ...string) string {
	t.Helper()
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		if os.Getenv("REQUIRE_FFMPEG") != "" {
			t.Fatal("ffmpeg is not installed")
		}
		t.Skip("ffmpeg is not installed")
	}
	path := filepath.Join(t.TempDir(), name)
	if output, err := exec.CommandContext(t.Context(), "ffmpeg", append(append([]string{"-v", "error"}, arguments...), path)...).CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, output)
	}
	return path
}

func TestAFilmIsMadeFitForTheLounge(t *testing.T) {
	// Larger, faster and quieter than the lounge wants it, with an odd height.
	source := record(t, "film.mkv", "-f", "lavfi", "-i", "testsrc2=size=1920x1081:rate=50:duration=12", "-f", "lavfi", "-i", "sine=frequency=440:duration=12",
		"-filter:a", "volume=0.05", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-metadata", "title=secret")
	contents, err := Tools{}.Inspect(t.Context(), source)
	if err != nil || !contents.HasPicture || !contents.HasSound {
		t.Fatalf("%+v, %v", contents, err)
	}
	target := filepath.Join(t.TempDir(), "playable.mp4")
	duration, size, err := Tools{}.Convert(t.Context(), recording.Video, source, target)
	if err != nil || duration < 12*time.Second || duration > 13*time.Second || size == 0 {
		t.Fatalf("%v, %d bytes, %v", duration, size, err)
	}
	body, err := os.ReadFile(target)
	if err != nil {
		t.Fatal(err)
	}
	if index, media := bytes.Index(body, []byte("moov")), bytes.Index(body, []byte("mdat")); index < 0 || index > media {
		t.Errorf("the index is at %d, behind the pictures at %d", index, media)
	}
	if bytes.Contains(body, []byte("secret")) {
		t.Error("the file still says where it came from")
	}
	described, _, err := run(t.Context(), "ffprobe", "-v", "error", "-select_streams", "v", "-skip_frame", "nokey", "-show_entries", "stream=width,height,avg_frame_rate:frame=pts_time", "-of", "csv", target)
	if err != nil {
		t.Fatal(err)
	}
	if text := string(described); !strings.Contains(text, "stream,1278,720,30/1") && !strings.Contains(text, "stream,1280,720,30/1") {
		t.Errorf("%s", text)
	} else if keyframes := strings.Count(text, "frame,"); keyframes < 6 {
		t.Errorf("%d places to jump to in 12 seconds", keyframes)
	}
	if loudness := loudnessOf(t, target); math.Abs(loudness+16) > 1 {
		t.Errorf("%v LUFS", loudness)
	}
}

func loudnessOf(t *testing.T, path string) float64 {
	t.Helper()
	filter, err := measureLoudness(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	var loudness float64
	for _, setting := range strings.Split(filter, ":") {
		if value, isLoudness := strings.CutPrefix(setting, "measured_I="); isLoudness {
			if err := json.Unmarshal([]byte(value), &loudness); err != nil {
				t.Fatal(err)
			}
		}
	}
	return loudness
}

// A browser writes the beginning of the file before it knows the end.
func TestALengthThatIsNotWrittenDown(t *testing.T) {
	source := record(t, "browser.webm", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=15:duration=14", "-f", "lavfi", "-i", "sine=duration=14",
		"-c:v", "libvpx", "-deadline", "realtime", "-c:a", "libopus", "-live", "1", "-f", "webm")
	contents, err := Tools{}.Inspect(t.Context(), source)
	if err != nil || !contents.HasPicture || contents.Duration < 13*time.Second || contents.Duration > 15*time.Second {
		t.Errorf("%+v, %v", contents, err)
	}
}

func TestASongAndItsVoice(t *testing.T) {
	source := record(t, "song.wav", "-f", "lavfi", "-i", "sine=duration=11")
	target := filepath.Join(t.TempDir(), "playable.m4a")
	if _, _, err := (Tools{}).Convert(t.Context(), recording.Audio, source, target); err != nil {
		t.Fatal(err)
	}
	voice := filepath.Join(t.TempDir(), "voice.json")
	if err := (Tools{}).MeasureVoice(t.Context(), target, voice); err != nil {
		t.Fatal(err)
	}
	body, err := os.ReadFile(voice)
	var track contracts.VoiceTrack
	if err != nil || json.Unmarshal(body, &track) != nil || len(track.Levels) < 11*1000/frameMilliseconds {
		t.Errorf("%d levels, %v", len(track.Levels), err)
	}
}

func TestSilenceIsNoSong(t *testing.T) {
	source := record(t, "silence.wav", "-f", "lavfi", "-i", "anullsrc=duration=11")
	if _, _, err := (Tools{}).Convert(t.Context(), recording.Audio, source, filepath.Join(t.TempDir(), "out.m4a")); !errors.Is(err, application.ErrSilent) {
		t.Errorf("got %v", err)
	}
}

// A playlist is the known way to make ffmpeg read files it should not.
func TestOnlyFilesThatHoldEverythingAreOpened(t *testing.T) {
	secret := record(t, "secret.ts", "-f", "lavfi", "-i", "sine=duration=11", "-f", "mpegts")
	for name, body := range map[string]string{
		"a playlist":  "#EXTM3U\n#EXT-X-TARGETDURATION:11\n#EXTINF:11,\nfile:" + secret + "\n#EXT-X-ENDLIST\n",
		"a list":      "ffconcat version 1.0\nfile '" + secret + "'\n",
		"plain words": "just some words",
	} {
		path := filepath.Join(t.TempDir(), "song.mp3")
		if err := os.WriteFile(path, []byte(body), fileMode); err != nil {
			t.Fatal(err)
		}
		if contents, err := (Tools{}).Inspect(t.Context(), path); err != nil || contents != (recording.Contents{}) {
			t.Errorf("%s was opened: %+v, %v", name, contents, err)
		}
		if _, _, err := (Tools{}).Convert(t.Context(), recording.Audio, path, filepath.Join(t.TempDir(), "out.m4a")); !errors.Is(err, application.ErrUnreadable) {
			t.Errorf("%s was converted: %v", name, err)
		}
	}
}
