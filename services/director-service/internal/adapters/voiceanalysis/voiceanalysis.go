// Package voiceanalysis measures recordings with ffmpeg.
package voiceanalysis

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
)

const (
	samplesPerSecond  = 8000
	frameMilliseconds = 50
	samplesPerFrame   = samplesPerSecond * frameMilliseconds / 1000
	loudest           = 100
	longestRecording  = "1200" // seconds
	directoryMode     = 0o755
	fileMode          = 0o644
)

var ErrSilentRecording = errors.New("the recording holds no sound")

type Analyzer struct {
	OutputDirectory string
	PublicPath      string // where the web server shows OutputDirectory
}

const (
	publicPath = "/media/voice"
	directory  = "voice"
)

// NewAnalyzer writes where the proxy serves files from.
func NewAnalyzer(mediaDirectory string) Analyzer {
	return Analyzer{OutputDirectory: filepath.Join(mediaDirectory, directory), PublicPath: publicPath}
}

func (analyzer Analyzer) Analyze(ctx context.Context, recordingPath string) (string, error) {
	command := exec.CommandContext(ctx, "ffmpeg", "-nostdin", "-v", "error", "-t", longestRecording, "-i", recordingPath,
		"-vn", "-ac", "1", "-ar", fmt.Sprint(samplesPerSecond), "-f", "s16le", "pipe:1")
	var problems bytes.Buffer
	command.Stderr = &problems
	samples, err := command.StdoutPipe()
	if err != nil {
		return "", err
	}
	if err := command.Start(); err != nil {
		return "", err
	}
	levels, readErr := measure(samples)
	if err := command.Wait(); err != nil {
		return "", fmt.Errorf("ffmpeg: %w: %s", err, bytes.TrimSpace(problems.Bytes()))
	}
	if readErr != nil {
		return "", readErr
	}
	body, err := json.Marshal(contracts.VoiceTrack{FrameMilliseconds: frameMilliseconds, Levels: levels})
	if err != nil {
		return "", err
	}
	// Named after its content, so browsers may keep it forever.
	digest := sha256.Sum256(body)
	name := hex.EncodeToString(digest[:16]) + ".json"
	if err := os.MkdirAll(analyzer.OutputDirectory, directoryMode); err != nil {
		return "", err
	}
	return analyzer.PublicPath + "/" + name, os.WriteFile(filepath.Join(analyzer.OutputDirectory, name), body, fileMode)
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
		return nil, ErrSilentRecording
	}
	levels := make([]int, len(loudness))
	for index, level := range loudness {
		levels[index] = int(math.Round(level / peak * loudest))
	}
	return levels, nil
}
