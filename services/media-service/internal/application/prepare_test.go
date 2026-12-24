package application

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/domain/recording"
)

// studio plays every part around the use case.
type studio struct {
	contents   recording.Contents
	fetchErr   error
	convertErr error
	publishErr error
	published  []string
	isClean    bool
}

func (studio *studio) Fetch(context.Context, string, string) error { return studio.fetchErr }
func (studio *studio) Publish(_ context.Context, key, contentType, _ string) error {
	studio.published = append(studio.published, key+" "+contentType)
	return studio.publishErr
}
func (studio *studio) Inspect(context.Context, string) (recording.Contents, error) {
	return studio.contents, nil
}
func (studio *studio) Convert(context.Context, recording.Kind, string, string) (time.Duration, int64, error) {
	return time.Minute, 7, studio.convertErr
}
func (studio *studio) MeasureVoice(context.Context, string, string) error { return nil }
func (studio *studio) Open() (string, func(), error) {
	return "directory", func() { studio.isClean = true }, nil
}

func (studio *studio) prepare(ctx context.Context) (Result, error) {
	return Prepare{Originals: studio, Stage: studio, Tools: studio, Workshop: studio}.Execute(ctx, Job{RecordingID: "song", OriginalKey: "song"})
}

func TestAFilmedSongIsPublished(t *testing.T) {
	studio := &studio{contents: recording.Contents{HasSound: true, HasPicture: true, Duration: time.Minute}}
	result, err := studio.prepare(t.Context())
	want := Result{RecordingID: "song", Kind: recording.Video, Duration: time.Minute, Bytes: 7, PlayableKey: "song.mp4", VoiceTrackKey: "song.json"}
	if err != nil || result != want {
		t.Fatalf("%+v, %v", result, err)
	}
	if !slices.Equal(studio.published, []string{"song.json application/json", "song.mp4 video/mp4"}) || !studio.isClean {
		t.Errorf("%v, clean %v", studio.published, studio.isClean)
	}
}

func TestWhatIsAnAnswerAndWhatIsTriedAgain(t *testing.T) {
	song := recording.Contents{HasSound: true, Duration: time.Minute}
	noStore := errors.New("the store is away")
	for name, testCase := range map[string]struct {
		studio  studio
		refusal recording.Refusal
		err     error
	}{
		"nothing was uploaded":  {studio: studio{fetchErr: ErrOriginalMissing}, refusal: recording.Missing},
		"no media":              {studio: studio{}, refusal: recording.NotMedia},
		"a broken file":         {studio: studio{contents: song, convertErr: fmt.Errorf("ffmpeg: %w", ErrUnreadable)}, refusal: recording.Broken},
		"silence":               {studio: studio{contents: song, convertErr: ErrSilent}, refusal: recording.NoSound},
		"half of it is missing": {studio: studio{contents: recording.Contents{HasSound: true, Duration: time.Hour / 6}}, refusal: recording.Broken},
		"a slow network":        {studio: studio{fetchErr: context.DeadlineExceeded}, err: context.DeadlineExceeded},
		"no store to read":      {studio: studio{fetchErr: noStore}, err: noStore},
		"no store to write":     {studio: studio{contents: song, publishErr: noStore}, err: noStore},
	} {
		t.Run(name, func(t *testing.T) {
			result, err := testCase.studio.prepare(t.Context())
			if result.Refusal != testCase.refusal || !errors.Is(err, testCase.err) {
				t.Errorf("%q, %v", result.Refusal, err)
			}
		})
	}
}

func TestAClosingInstanceBlamesNobody(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	studio := &studio{contents: recording.Contents{HasSound: true, Duration: time.Minute}, convertErr: ErrUnreadable}
	if result, err := studio.prepare(ctx); !errors.Is(err, context.Canceled) || result.Refusal != recording.Accepted {
		t.Errorf("%+v, %v", result, err)
	}
}
