// Package ffmpeg inspects and converts recordings that strangers may have made.
package ffmpeg

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/domain/recording"
)

// A playlist can name other files and addresses. So only containers that hold
// everything themselves are opened, and nothing but local files is read.
const containers = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,aac,flac,wav,ogg,aiff,avi,asf,mpegts,mpeg,flv"

var safeInput = []string{"-protocol_whitelist", "file", "-format_whitelist", containers}

const (
	loudnessTarget    = "loudnorm=I=-16:TP=-1.5:LRA=11"
	audioBitrate      = "160k"
	audioRate         = "48000"
	videoFilter       = `scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps='min(30,source_fps)'`
	videoQuality      = "25"
	videoBitrate      = "1800k"
	videoBuffer       = "3600k"
	everyTwoSeconds   = "expr:gte(t,n_forced*2)"
	waitForPipes      = 2 * time.Second
	attachedPicture   = 1
	maximumComplaints = 300
	// What the tools say is about the whole file at its end. A damaged file may
	// make them complain about every packet before that.
	keptOutput = 1 << 20
)

type Tools struct{}

func (tools Tools) Inspect(ctx context.Context, path string) (recording.Contents, error) {
	arguments := append([]string{"-v", "error"}, safeInput...)
	output, _, err := run(ctx, "ffprobe", append(arguments, "-print_format", "json", "-show_format", "-show_streams", path)...)
	if errors.Is(err, errKilled) {
		return recording.Contents{}, err
	}
	if errors.Is(err, application.ErrUnreadable) {
		return recording.Contents{}, nil // a file that holds nothing
	}
	if err != nil {
		return recording.Contents{}, err
	}
	var probed struct {
		Format  struct{ Duration string }
		Streams []struct {
			Type        string         `json:"codec_type"`
			Disposition map[string]int `json:"disposition"`
		}
	}
	if err := json.Unmarshal(output, &probed); err != nil {
		return recording.Contents{}, fmt.Errorf("%w: ffprobe: %w", application.ErrUnreadable, err)
	}
	contents := recording.Contents{}
	for _, stream := range probed.Streams {
		contents.HasSound = contents.HasSound || stream.Type == "audio"
		contents.HasPicture = contents.HasPicture || stream.Type == "video" && stream.Disposition["attached_pic"] != attachedPicture
	}
	seconds, err := strconv.ParseFloat(probed.Format.Duration, 64)
	if err != nil && contents.HasSound {
		contents.Duration, err = playThrough(ctx, path)
		return contents, err
	}
	contents.Duration = time.Duration(seconds * float64(time.Second))
	return contents, nil
}

// playThrough finds the length of a file that does not say it. What a browser or
// a streaming program records is like that. Nothing is decoded, so it is quick.
func playThrough(ctx context.Context, path string) (time.Duration, error) {
	arguments := append([]string{"-nostdin", "-nostats", "-v", "error"}, safeInput...)
	aLittleTooLong := strconv.Itoa(int((recording.Longest + time.Second).Seconds()))
	report, _, err := run(ctx, "ffmpeg", append(arguments, "-i", path, "-map", "0:a:0", "-c", "copy", "-t", aLittleTooLong, "-progress", "pipe:1", "-f", "null", "-")...)
	if errors.Is(err, application.ErrUnreadable) {
		return 0, nil // counts as too short
	}
	if err != nil {
		return 0, err
	}
	var length time.Duration
	for line := range strings.Lines(string(report)) {
		if value, isPosition := strings.CutPrefix(strings.TrimSpace(line), "out_time_us="); isPosition {
			microseconds, _ := strconv.ParseInt(value, 10, 64) // "N/A" before the first sound
			length = max(length, time.Duration(microseconds)*time.Microsecond)
		}
	}
	return length, nil
}

func (tools Tools) Convert(ctx context.Context, kind recording.Kind, source, target string) (time.Duration, int64, error) {
	leveled, err := measureLoudness(ctx, source)
	if err != nil {
		return 0, 0, err
	}
	arguments := inputOf(source)
	arguments = append(arguments, "-map", "0:a:0")
	if kind == recording.Video {
		arguments = append(arguments, "-map", "0:V:0", "-vf", videoFilter, "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "main", "-pix_fmt", "yuv420p",
			"-crf", videoQuality, "-maxrate", videoBitrate, "-bufsize", videoBuffer, "-force_key_frames", everyTwoSeconds)
	}
	// Nothing the camera wrote about itself or its owner travels on.
	arguments = append(arguments, "-af", leveled, "-c:a", "aac", "-b:a", audioBitrate, "-ar", audioRate, "-ac", "2",
		"-map_metadata", "-1", "-map_chapters", "-1", "-movflags", "+faststart", "-y", target)
	if _, _, err := run(ctx, "ffmpeg", arguments...); err != nil {
		return 0, 0, err
	}
	converted, err := tools.Inspect(ctx, target)
	if err != nil {
		return 0, 0, err
	}
	file, err := os.Stat(target)
	if err != nil {
		return 0, 0, err
	}
	return converted.Duration.Truncate(time.Millisecond), file.Size(), nil
}

func inputOf(source string) []string {
	arguments := append([]string{"-nostdin", "-hide_banner", "-nostats", "-v", "info"}, safeInput...)
	return append(arguments, "-t", strconv.Itoa(int(recording.Longest.Seconds())), "-i", source)
}

// measureLoudness listens once, so that the second pass turns the volume by one
// fixed amount. A single pass would keep turning it and flatten the music.
func measureLoudness(ctx context.Context, source string) (filter string, err error) {
	_, report, err := run(ctx, "ffmpeg", append(inputOf(source), "-map", "0:a:0", "-af", loudnessTarget+":print_format=json", "-f", "null", "-")...)
	if err != nil {
		return "", err
	}
	var measured struct {
		Loudness  string `json:"input_i"`
		Peak      string `json:"input_tp"`
		Range     string `json:"input_lra"`
		Threshold string `json:"input_thresh"`
		Offset    string `json:"target_offset"`
	}
	begin, end := bytes.LastIndexByte(report, '{'), bytes.LastIndexByte(report, '}')
	if begin < 0 || end < begin {
		return "", errors.New("ffmpeg did not say how loud the file is")
	}
	if err := json.Unmarshal(report[begin:end+1], &measured); err != nil {
		return "", fmt.Errorf("loudness: %w", err)
	}
	if loudness, err := strconv.ParseFloat(measured.Loudness, 64); err != nil || loudness < quietest {
		return "", application.ErrSilent
	}
	return fmt.Sprintf("%s:measured_I=%s:measured_TP=%s:measured_LRA=%s:measured_thresh=%s:offset=%s:linear=true",
		loudnessTarget, measured.Loudness, measured.Peak, measured.Range, measured.Threshold, measured.Offset), nil
}

// quietest is what the meter reports for silence, in LUFS.
const quietest = -69.0

// errKilled still blames the file, because it may need more memory than there
// is. But nobody knows what is in it.
var errKilled = fmt.Errorf("%w: the tool was killed", application.ErrUnreadable)

// ending keeps only the last bytes that are written to it.
type ending struct{ bytes []byte }

func (ending *ending) Write(some []byte) (int, error) {
	ending.bytes = append(ending.bytes, some...)
	if surplus := len(ending.bytes) - keptOutput; surplus > 0 {
		ending.bytes = append(ending.bytes[:0], ending.bytes[surplus:]...)
	}
	return len(some), nil
}

// run blames the file when a tool ends with an error, unless it was stopped.
func run(ctx context.Context, name string, arguments ...string) (output, complaints []byte, err error) {
	command := exec.CommandContext(ctx, name, arguments...)
	command.WaitDelay = waitForPipes
	var written, reported ending
	command.Stdout, command.Stderr = &written, &reported
	err = command.Run()
	if ctx.Err() != nil {
		return nil, nil, ctx.Err()
	}
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		if exit.ExitCode() < 0 {
			return nil, nil, fmt.Errorf("%s: %w", name, errKilled)
		}
		complaint := bytes.TrimSpace(reported.bytes)
		return nil, nil, fmt.Errorf("%w: %s: %s", application.ErrUnreadable, name, complaint[max(0, len(complaint)-maximumComplaints):])
	}
	return written.bytes, reported.bytes, err
}
