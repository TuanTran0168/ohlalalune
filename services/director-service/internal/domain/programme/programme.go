// Package programme turns what a person planned for an evening into a timeline.
package programme

import (
	"errors"
	"fmt"
	"maps"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

type Programme struct {
	Title               string
	Mode                show.Mode
	SceneryKeys         []string
	Look                scene.Look
	Seed                int64
	StartsAt            time.Time
	DoorsOpenBefore     time.Duration
	Performances        []PlannedPerformance
	RunningOrder        []PlannedSegment
	DayParts            []PlannedDayPart
	RequestableSongKeys []string
	Encore              *PlannedEncore
	// RecordingIDs are the uploaded recordings that must stay while this is performed.
	RecordingIDs []string
}

const encoreCountID = "encore-count"

// PlannedEncore is sung only when enough of the room asks for it.
type PlannedEncore struct {
	SongKey     string
	StagingMode show.StagingMode
}

// Evening is a programme that can be performed. Requestable, by identifier, and
// Encore are not part of the timeline until the room decides so.
type Evening struct {
	Timeline    show.Timeline
	Requestable map[string]show.Performance
	Encore      *show.Encore
}

// Hidden is what may be performed without being in the running order.
func (evening Evening) Hidden() []show.Performance {
	hidden := slices.Collect(maps.Values(evening.Requestable))
	if evening.Encore != nil {
		hidden = append(hidden, evening.Encore.Performance)
	}
	return hidden
}

type PlannedPerformance struct {
	Key  string
	Mood scene.Mood
	show.Performance
}

type PlannedSegment struct {
	Kind          show.SegmentKind
	SongKey       string
	StagingMode   show.StagingMode
	Duration      time.Duration
	IsRequestSlot bool
	Caption       string
}

const (
	defaultBlackout  = 4 * time.Second
	defaultWalkOn    = 6 * time.Second
	defaultInterlude = 12 * time.Second
	defaultFinale    = 20 * time.Second
	shortestSong     = 10 * time.Second
)

var defaultDurations = map[show.SegmentKind]time.Duration{
	show.SegmentBlackout: defaultBlackout, show.SegmentWalkOn: defaultWalkOn,
	show.SegmentInterlude: defaultInterlude, show.SegmentFinale: defaultFinale,
}

// Compile reports every mistake it finds, all of them as ErrInvalidDraft.
func Compile(plan Programme, newID func() string) (Evening, error) {
	var problems []error
	reject := func(format string, arguments ...any) { problems = append(problems, fmt.Errorf(format, arguments...)) }

	if plan.Title == "" {
		reject("the programme needs a title")
	}
	if plan.Mode != show.ModeOnce && plan.Mode != show.ModeLoop {
		reject("mode %q must be %q or %q", plan.Mode, show.ModeOnce, show.ModeLoop)
	}
	if len(plan.SceneryKeys) == 0 {
		reject("the programme needs at least one scenery")
	}
	if len(plan.RunningOrder) == 0 {
		reject("the running order is empty")
	}
	if err := plan.Look.Check(); err != nil {
		problems = append(problems, err)
	}
	scenes := map[string]show.Scene{}
	for _, key := range plan.SceneryKeys {
		compiled, sceneErr := scene.Compile(key, plan.Seed, plan.StartsAt, plan.Look)
		if sceneErr != nil {
			problems = append(problems, sceneErr)
		}
		scenes[key] = compiled
	}

	byKey, identifiers := map[string]show.Performance{}, map[string]string{}
	for _, planned := range plan.Performances {
		performance, performanceErr := compilePerformance(planned)
		// Whoever chose clothes chose them for the whole evening.
		if plan.Look.Costume == "" {
			performance.Costume = performance.DressForSong()
		}
		if performanceErr != nil {
			reject("song %q: %w", planned.Key, performanceErr)
		}
		if _, isDuplicate := byKey[planned.Key]; isDuplicate || planned.Key == "" {
			reject("song key %q is empty or used twice", planned.Key)
		}
		byKey[planned.Key], identifiers[planned.Key] = performance, newID()
	}

	segments, performances := []show.Segment{}, map[string]show.Performance{}
	for index, planned := range plan.RunningOrder {
		segment, segmentErr := compileSegment(planned, plan.Mode, byKey)
		if segmentErr != nil {
			reject("running order %d: %w", index+1, segmentErr)
			continue
		}
		segment.ID = fmt.Sprintf("s%d", index+1)
		if planned.Kind == show.SegmentSong {
			segment.PerformanceID = identifiers[planned.SongKey]
			performances[segment.PerformanceID] = byKey[planned.SongKey]
		}
		segments = append(segments, segment)
	}
	encore, encoreErr := compileEncore(plan, byKey, identifiers)
	if encoreErr != nil {
		reject("encore: %w", encoreErr)
	}
	if encore != nil && len(segments) > 0 {
		asking := &segments[len(segments)-1]
		asking.EncoreShare = show.EncoreShare
		if plan.RunningOrder[len(plan.RunningOrder)-1].Duration <= 0 {
			asking.Duration = show.EncoreListen
		}
		segments = append(segments, show.Segment{ID: encoreCountID, Kind: show.SegmentFinale, Duration: show.EncoreCount, Caption: asking.Caption})
	}
	show.LayOut(segments)
	show.CastSingers(segments, performances)
	parts := []show.DayPart{}
	for _, part := range plan.DayParts {
		if part.FirstSegment < len(segments) { // or the running order was refused above
			parts = append(parts, show.DayPart{Offset: segments[part.FirstSegment].Offset, Theme: part.Theme, SceneryKey: part.SceneryKey})
		}
	}

	requestable := map[string]show.Performance{}
	for _, key := range plan.RequestableSongKeys {
		performance, known := byKey[key]
		if !known {
			reject("requestable song %q is not defined", key)
			continue
		}
		requestable[identifiers[key]] = performance
	}
	if err := errors.Join(problems...); err != nil {
		return Evening{}, fmt.Errorf("%w: %w", ErrInvalidDraft, err)
	}
	startsAt := plan.StartsAt.UTC().Truncate(time.Millisecond)
	timeline := show.Timeline{
		ShowID: newID(), Revision: 1, Title: plan.Title, Status: show.StatusScheduled, Mode: plan.Mode,
		SceneryKeys: plan.SceneryKeys, Scenes: scenes, DoorsOpenAt: startsAt.Add(-plan.DoorsOpenBefore), StartsAt: startsAt,
		DayParts: parts, Segments: segments, Performances: performances,
	}
	return Evening{Timeline: timeline, Requestable: requestable, Encore: encore}, nil
}

func compileEncore(plan Programme, songs map[string]show.Performance, identifiers map[string]string) (*show.Encore, error) {
	if plan.Encore == nil {
		return nil, nil
	}
	if plan.Mode != show.ModeOnce {
		return nil, errors.New("an always-open room has no end to ask for more")
	}
	if last := len(plan.RunningOrder) - 1; last < 0 || plan.RunningOrder[last].Kind != show.SegmentFinale {
		return nil, errors.New("the room asks for it in the finale, which has to be last")
	}
	planned := PlannedSegment{Kind: show.SegmentSong, SongKey: plan.Encore.SongKey, StagingMode: plan.Encore.StagingMode}
	segment, err := compileSegment(planned, plan.Mode, songs)
	return &show.Encore{PerformanceID: identifiers[plan.Encore.SongKey], Performance: songs[plan.Encore.SongKey], StagingMode: segment.StagingMode}, err
}

func compilePerformance(planned PlannedPerformance) (show.Performance, error) {
	performance := planned.Performance
	if performance.Title == "" {
		return performance, errors.New("a title is missing")
	}
	if performance.Duration < shortestSong {
		return performance, fmt.Errorf("the duration must be at least %v", shortestSong)
	}
	if err := performance.Validate(); err != nil {
		return performance, err
	}
	singer, err := performance.CastSinger()
	if err != nil {
		return performance, err
	}
	performance.Singer = singer
	if performance.Genre != "" {
		if err := performance.Genre.Check(); err != nil {
			return performance, err
		}
	}
	lighting, err := scene.ComposeLighting(planned.Mood, performance.Tempo(), performance.Duration)
	performance.Lighting = lighting
	return performance, err
}

func compileSegment(planned PlannedSegment, mode show.Mode, songs map[string]show.Performance) (show.Segment, error) {
	segment := show.Segment{Kind: planned.Kind, Duration: planned.Duration, StagingMode: planned.StagingMode, IsRequestSlot: planned.IsRequestSlot, Caption: planned.Caption}
	if planned.Kind != show.SegmentSong {
		fallback, known := defaultDurations[planned.Kind]
		if !known {
			return segment, fmt.Errorf("unknown kind %q", planned.Kind)
		}
		if segment.Duration <= 0 {
			segment.Duration = fallback
		}
		if planned.IsRequestSlot || planned.StagingMode != "" || planned.SongKey != "" {
			return segment, errors.New("only a song can be staged or requested")
		}
		return segment, nil
	}
	performance, known := songs[planned.SongKey]
	if !known {
		return segment, fmt.Errorf("song %q is not defined", planned.SongKey)
	}
	if planned.IsRequestSlot && mode == show.ModeLoop {
		return segment, errors.New("an always-open room has no request slots")
	}
	segment.Duration = performance.Duration
	if segment.StagingMode == "" {
		segment.StagingMode = performance.PreferredStaging("")
	}
	return segment, performance.CheckStaging(segment.StagingMode)
}
