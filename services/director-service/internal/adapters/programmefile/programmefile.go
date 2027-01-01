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

const (
	defaultDoorsOpen = 20 * time.Minute
	hourOfDay        = "15:04"
)

type document struct {
	Title           string        `yaml:"title"`
	Mode            string        `yaml:"mode"`
	Sceneries       []string      `yaml:"sceneries"`
	Look            look          `yaml:"look"`
	Seed            int64         `yaml:"seed"`
	StartsAt        time.Time     `yaml:"startsAt"`
	DoorsOpenBefore time.Duration `yaml:"doorsOpenBefore"`
	Songs           []song        `yaml:"songs"`
	RunningOrder    []segment     `yaml:"runningOrder"`
	DayParts        []dayPart     `yaml:"dayParts"`
	Requestable     []string      `yaml:"requestable"`
	Encore          *encore       `yaml:"encore"`
}

type look struct {
	Band    string `yaml:"band"`
	Costume string `yaml:"costume"`
	Weather string `yaml:"weather"`
	Flower  string `yaml:"flower"`
}

type encore struct {
	Song    string `yaml:"song"`
	Staging string `yaml:"staging"`
}

// dayPart replaces the running order in a room whose music follows the hour.
type dayPart struct {
	From    string   `yaml:"from"`
	Theme   string   `yaml:"theme"`
	Genres  []string `yaml:"genres"`
	Scenery string   `yaml:"scenery"`
}

type song struct {
	Key            string        `yaml:"key"`
	Title          string        `yaml:"title"`
	Artist         string        `yaml:"artist"`
	Singer         string        `yaml:"singer"`
	Genre          string        `yaml:"genre"`
	Duration       time.Duration `yaml:"duration"`
	BeatsPerMinute int           `yaml:"beatsPerMinute"`
	Mood           string        `yaml:"mood"`
	RightsNote     string        `yaml:"rightsNote"`
	Source         struct {
		Kind        string        `yaml:"kind"`
		VideoID     string        `yaml:"videoId"`
		Provider    string        `yaml:"provider"`
		TrackID     string        `yaml:"trackId"`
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
		Title: file.Title, Mode: show.Mode(file.Mode), SceneryKeys: file.Sceneries, Look: scene.Look(file.Look), Seed: file.Seed,
		StartsAt: file.StartsAt, DoorsOpenBefore: file.DoorsOpenBefore, RequestableSongKeys: file.Requestable,
	}
	if file.Encore != nil {
		plan.Encore = &programme.PlannedEncore{SongKey: file.Encore.Song, StagingMode: show.StagingMode(file.Encore.Staging)}
	}
	for _, item := range file.Songs {
		planned := programme.PlannedPerformance{Key: item.Key, Mood: scene.Mood(item.Mood), Performance: show.Performance{
			Title: item.Title, Artist: item.Artist, Singer: show.Singer(item.Singer), Genre: genreOf(item), Duration: item.Duration, BeatsPerMinute: item.BeatsPerMinute, RightsNote: item.RightsNote,
			Source: show.Source{
				Kind: show.SourceKind(item.Source.Kind), VideoID: item.Source.VideoID, Provider: item.Source.Provider, TrackID: item.Source.TrackID, StartAt: item.Source.StartAt,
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
	if len(file.DayParts) > 0 {
		return byHour(plan, file)
	}
	return plan, nil
}

// genreOf is what the file says, or else how the band plays the tune.
func genreOf(item song) show.Genre {
	tune, _ := show.FindHouseTune(item.Source.Arrangement)
	return tune.GenreOr(show.Genre(item.Genre))
}

func byHour(plan programme.Programme, file document) (programme.Programme, error) {
	if len(file.RunningOrder) > 0 || len(file.Sceneries) > 0 || plan.Mode != show.ModeLoop {
		return plan, errors.New("programme file: the parts of a day replace the running order and the sceneries of a loop")
	}
	parts, songs := make([]programme.DayPart, len(file.DayParts)), make([]programme.DaySong, len(file.Songs))
	for index, part := range file.DayParts {
		from, err := time.Parse(hourOfDay, part.From)
		if err != nil {
			return plan, fmt.Errorf("programme file: %w", err)
		}
		startsAt := time.Duration(from.Hour())*time.Hour + time.Duration(from.Minute())*time.Minute
		parts[index] = programme.DayPart{StartsAt: startsAt, Theme: part.Theme, SceneryKey: part.Scenery}
		for _, genre := range part.Genres {
			parts[index].Genres = append(parts[index].Genres, show.Genre(genre))
		}
	}
	for index, item := range file.Songs {
		songs[index] = programme.DaySong{Key: item.Key}
	}
	return plan.ByHour(parts, songs, "")
}
