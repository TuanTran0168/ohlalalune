// Package programmefile reads the YAML files in programmes/.
package programmefile

import (
	"errors"
	"fmt"
	"io"
	"time"

	"gopkg.in/yaml.v3"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const defaultDoorsOpen = 20 * time.Minute

type document struct {
	Title           string        `yaml:"title"`
	Mode            string        `yaml:"mode"`
	Sceneries       []string      `yaml:"sceneries"`
	Seed            int64         `yaml:"seed"`
	StartsAt        time.Time     `yaml:"startsAt"`
	DoorsOpenBefore time.Duration `yaml:"doorsOpenBefore"`
	Songs           []song        `yaml:"songs"`
	RunningOrder    []segment     `yaml:"runningOrder"`
	Requestable     []string      `yaml:"requestable"`
	Encore          *encore       `yaml:"encore"`
}

type encore struct {
	Song    string `yaml:"song"`
	Staging string `yaml:"staging"`
}

type song struct {
	Key            string        `yaml:"key"`
	Title          string        `yaml:"title"`
	Artist         string        `yaml:"artist"`
	Singer         string        `yaml:"singer"`
	Duration       time.Duration `yaml:"duration"`
	BeatsPerMinute int           `yaml:"beatsPerMinute"`
	Mood           string        `yaml:"mood"`
	RightsNote     string        `yaml:"rightsNote"`
	Source         struct {
		Kind        string        `yaml:"kind"`
		VideoID     string        `yaml:"videoId"`
		StartAt     time.Duration `yaml:"startAt"`
		URL         string        `yaml:"url"`
		Arrangement string        `yaml:"arrangement"`
	} `yaml:"source"`
}

type segment struct {
	Kind        string        `yaml:"kind"`
	Song        string        `yaml:"song"`
	Staging     string        `yaml:"staging"`
	Duration    time.Duration `yaml:"duration"`
	RequestSlot bool          `yaml:"requestSlot"`
	Caption     string        `yaml:"caption"`
}

// Read refuses fields it does not know: a misspelled one must not be ignored.
func Read(source io.Reader) (programme.Programme, error) {
	decoder := yaml.NewDecoder(source)
	decoder.KnownFields(true)
	var file document
	if err := decoder.Decode(&file); err != nil {
		return programme.Programme{}, fmt.Errorf("programme file: %w", err)
	}
	if err := decoder.Decode(new(document)); !errors.Is(err, io.EOF) {
		return programme.Programme{}, errors.New("programme file: only one programme per file")
	}
	if file.DoorsOpenBefore == 0 {
		file.DoorsOpenBefore = defaultDoorsOpen
	}
	plan := programme.Programme{
		Title: file.Title, Mode: show.Mode(file.Mode), SceneryKeys: file.Sceneries, Seed: file.Seed,
		StartsAt: file.StartsAt, DoorsOpenBefore: file.DoorsOpenBefore, RequestableSongKeys: file.Requestable,
	}
	if file.Encore != nil {
		plan.Encore = &programme.PlannedEncore{SongKey: file.Encore.Song, StagingMode: show.StagingMode(file.Encore.Staging)}
	}
	for _, item := range file.Songs {
		planned := programme.PlannedPerformance{Key: item.Key, Mood: scene.Mood(item.Mood), Performance: show.Performance{
			Title: item.Title, Artist: item.Artist, Singer: show.Singer(item.Singer), Duration: item.Duration, BeatsPerMinute: item.BeatsPerMinute, RightsNote: item.RightsNote,
			Source: show.Source{
				Kind: show.SourceKind(item.Source.Kind), VideoID: item.Source.VideoID, StartAt: item.Source.StartAt,
				URL: item.Source.URL, ArrangementKey: item.Source.Arrangement,
			},
		}}
		plan.Performances = append(plan.Performances, planned)
	}
	for _, item := range file.RunningOrder {
		plan.RunningOrder = append(plan.RunningOrder, programme.PlannedSegment{
			Kind: show.SegmentKind(item.Kind), SongKey: item.Song, StagingMode: show.StagingMode(item.Staging),
			Duration: item.Duration, IsRequestSlot: item.RequestSlot, Caption: item.Caption,
		})
	}
	return plan, nil
}
