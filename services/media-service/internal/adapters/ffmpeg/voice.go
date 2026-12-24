package ffmpeg

import (
	"bufio"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/application"
)

const (
	samplesPerSecond  = 8000
	frameMilliseconds = 50
	samplesPerFrame   = samplesPerSecond * frameMilliseconds / 1000
	loudest           = 100
	fileMode          = 0o600
)

func (tools Tools) MeasureVoice(ctx context.Context, source, target string) error {
	arguments := append([]string{"-nostdin", "-v", "error"}, safeInput...)
	command := exec.CommandContext(ctx, "ffmpeg", append(arguments, "-i", source, "-vn", "-ac", "1", "-ar", fmt.Sprint(samplesPerSecond), "-f", "s16le", "pipe:1")...)
	command.WaitDelay = waitForPipes
	samples, err := command.StdoutPipe()
	if err != nil {
		return err
	}
	if err := command.Start(); err != nil {
		return err
	}
	levels, readErr := measure(samples)
	err = command.Wait()
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil {
		return fmt.Errorf("%w: %w", application.ErrUnreadable, err)
	}
	if readErr != nil {
		return readErr
	}
	body, err := json.Marshal(contracts.VoiceTrack{FrameMilliseconds: frameMilliseconds, Levels: levels})
	if err != nil {
		return err
	}
	return os.WriteFile(target, body, fileMode)
}

// measure returns the loudness of every frame relative to the loudest one.
func measure(samples io.Reader) ([]int, error) {
	reader, frame := bufio.NewReader(samples), make([]int16, samplesPerFrame)
	var loudness []float64
	peak := 0.0
	for {
		err := binary.Read(reader, binary.LittleEndian, frame)
		if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
			break
		}
		if err != nil {
			return nil, err
		}
		sum := 0.0
		for _, sample := range frame {
			sum += float64(sample) * float64(sample)
		}
		level := math.Sqrt(sum / samplesPerFrame)
		loudness, peak = append(loudness, level), max(peak, level)
	}
	if peak == 0 {
		return nil, application.ErrSilent
	}
	levels := make([]int, len(loudness))
	for index, level := range loudness {
		levels[index] = int(math.Round(level / peak * loudest))
	}
	return levels, nil
}
