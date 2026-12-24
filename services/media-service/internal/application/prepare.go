// Package application turns an uploaded file into something the lounge can play.
package application

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/domain/recording"
)

var (
	ErrOriginalMissing = errors.New("the uploaded file is not there")
	// ErrUnreadable means that the tools gave up on the file itself.
	ErrUnreadable = errors.New("the file cannot be read as music or film")
	ErrSilent     = errors.New("there is no sound in the file")
)

type Job struct {
	RecordingID string
	OriginalKey string
	ExpiresAt   time.Time
}

type Result struct {
	RecordingID   string
	ExpiresAt     time.Time // of the job, to tell its attempts apart
	Refusal       recording.Refusal
	Kind          recording.Kind
	Duration      time.Duration
	Bytes         int64
	PlayableKey   string
	VoiceTrackKey string
}

type Originals interface {
	// Fetch copies a file to a local path, or returns ErrOriginalMissing.
	Fetch(ctx context.Context, key, path string) error
}

type Stage interface {
	Publish(ctx context.Context, key, contentType, path string) error
}

// Tools read only local files. Every method returns ErrUnreadable or ErrSilent
// when the file is to blame.
type Tools interface {
	Inspect(ctx context.Context, path string) (recording.Contents, error)
	// Convert writes a file every browser plays, at the loudness of all others.
	Convert(ctx context.Context, kind recording.Kind, source, target string) (duration time.Duration, bytes int64, err error)
	// MeasureVoice writes how loud the file is over time.
	MeasureVoice(ctx context.Context, source, target string) error
}

type Workshop interface {
	// Open makes an empty directory of its own for one job.
	Open() (directory string, clean func(), err error)
}

type format struct{ extension, contentType string }

var formats = map[recording.Kind]format{
	recording.Audio: {extension: ".m4a", contentType: "audio/mp4"},
	recording.Video: {extension: ".mp4", contentType: "video/mp4"},
}

const (
	voiceTrackExtension   = ".json"
	voiceTrackContentType = "application/json"
	// JobLimit is long enough for the longest film on a small machine.
	JobLimit = 30 * time.Minute
)

type Prepare struct {
	Originals Originals
	Stage     Stage
	Tools     Tools
	Workshop  Workshop
}

// Execute may be repeated: the names of its results come from the recording, so
// a second run replaces the files of the first. It returns an error only for
// what may go better next time.
func (useCase Prepare) Execute(ctx context.Context, job Job) (Result, error) {
	limited, cancel := context.WithTimeout(ctx, JobLimit)
	defer cancel()
	result, err := useCase.work(limited, job)
	refused := Refuse(job, recording.Accepted)
	switch {
	case err == nil:
		return result, nil
	case ctx.Err() != nil:
		return refused, ctx.Err() // this instance is closing; another one starts over
	case limited.Err() != nil: // not the error itself: a slow network times out, too
		refused.Refusal = recording.Broken
	case errors.Is(err, ErrOriginalMissing):
		refused.Refusal = recording.Missing
	case errors.Is(err, ErrSilent):
		refused.Refusal = recording.NoSound
	case errors.Is(err, ErrUnreadable):
		refused.Refusal = recording.Broken
	default:
		return refused, err
	}
	return refused, nil
}

func Refuse(job Job, refusal recording.Refusal) Result {
	return Result{RecordingID: job.RecordingID, ExpiresAt: job.ExpiresAt, Refusal: refusal}
}

func (useCase Prepare) work(ctx context.Context, job Job) (Result, error) {
	directory, clean, err := useCase.Workshop.Open()
	if err != nil {
		return Result{}, err
	}
	defer clean()
	result := Result{RecordingID: job.RecordingID, ExpiresAt: job.ExpiresAt}
	original := directory + "/original"
	if err := useCase.Originals.Fetch(ctx, job.OriginalKey, original); err != nil {
		return result, err
	}
	contents, err := useCase.Tools.Inspect(ctx, original)
	if err != nil {
		return result, err
	}
	if result.Kind, result.Refusal = contents.Judge(); result.Refusal != recording.Accepted {
		return result, nil
	}
	chosen := formats[result.Kind]
	result.PlayableKey, result.VoiceTrackKey = job.RecordingID+chosen.extension, job.RecordingID+voiceTrackExtension
	playable, voiceTrack := directory+"/playable"+chosen.extension, directory+"/voice"+voiceTrackExtension
	if result.Duration, result.Bytes, err = useCase.Tools.Convert(ctx, result.Kind, original, playable); err != nil {
		return result, fmt.Errorf("convert: %w", err)
	}
	if result.Refusal = contents.Compare(result.Duration); result.Refusal != recording.Accepted {
		return result, nil
	}
	if err := useCase.Tools.MeasureVoice(ctx, playable, voiceTrack); err != nil {
		return result, fmt.Errorf("voice: %w", err)
	}
	return result, errors.Join(
		useCase.Stage.Publish(ctx, result.VoiceTrackKey, voiceTrackContentType, voiceTrack),
		useCase.Stage.Publish(ctx, result.PlayableKey, chosen.contentType, playable),
	)
}
