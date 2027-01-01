// Package contractmapping translates between the domain and the contracts. It
// is the only place that knows both shapes.
package contractmapping

import (
	"time"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/moderation"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func milliseconds(duration time.Duration) int64 { return duration.Milliseconds() }

func fromMilliseconds(value int64) time.Duration { return time.Duration(value) * time.Millisecond }

func Timeline(timeline show.Timeline) contracts.Timeline {
	segments := make([]contracts.Segment, len(timeline.Segments))
	for index, segment := range timeline.Segments {
		segments[index] = contracts.Segment{
			ID: segment.ID, Kind: string(segment.Kind),
			OffsetMilliseconds: milliseconds(segment.Offset), DurationMilliseconds: milliseconds(segment.Duration),
			PerformanceID: segment.PerformanceID, StagingMode: string(segment.StagingMode), SingerKey: string(segment.Singer), CostumeKey: segment.Costume,
			IsRequestSlot: segment.IsRequestSlot, Caption: segment.Caption, EncoreShare: segment.EncoreShare, RequestID: segment.RequestID,
		}
	}
	return contracts.Timeline{
		ShowID: timeline.ShowID, Revision: timeline.Revision, Title: timeline.Title,
		Status: contracts.ShowStatus(timeline.Status), Mode: contracts.ShowMode(timeline.Mode),
		SceneryKeys: timeline.SceneryKeys, Scenes: mapValues(timeline.Scenes, scene),
		DayParts:                dayParts(timeline.DayParts),
		DoorsOpenAtMilliseconds: timeline.DoorsOpenAt.UnixMilli(), StartsAtMilliseconds: timeline.StartsAt.UnixMilli(),
		TotalDurationMilliseconds: milliseconds(timeline.TotalDuration()),
		Segments:                  segments, Performances: mapValues(timeline.Performances, Performance),
	}
}

// ToTimeline leaves out what the contract does not carry: the length and the
// rights note of a performance, which only matter when a song is chosen.
func ToTimeline(timeline contracts.Timeline) show.Timeline {
	segments := make([]show.Segment, len(timeline.Segments))
	for index, segment := range timeline.Segments {
		segments[index] = show.Segment{
			ID: segment.ID, Kind: show.SegmentKind(segment.Kind),
			Offset: fromMilliseconds(segment.OffsetMilliseconds), Duration: fromMilliseconds(segment.DurationMilliseconds),
			PerformanceID: segment.PerformanceID, StagingMode: show.StagingMode(segment.StagingMode), Singer: show.Singer(segment.SingerKey), Costume: segment.CostumeKey,
			IsRequestSlot: segment.IsRequestSlot, Caption: segment.Caption, EncoreShare: segment.EncoreShare, RequestID: segment.RequestID,
		}
	}
	return show.Timeline{
		ShowID: timeline.ShowID, Revision: timeline.Revision, Title: timeline.Title,
		Status: show.Status(timeline.Status), Mode: show.Mode(timeline.Mode),
		SceneryKeys: timeline.SceneryKeys, Scenes: mapValues(timeline.Scenes, toScene),
		DayParts:    toDayParts(timeline.DayParts),
		DoorsOpenAt: time.UnixMilli(timeline.DoorsOpenAtMilliseconds).UTC(), StartsAt: time.UnixMilli(timeline.StartsAtMilliseconds).UTC(),
		Segments: segments, Performances: mapValues(timeline.Performances, ToPerformance),
	}
}

func dayParts(parts []show.DayPart) []contracts.DayPart {
	var mapped []contracts.DayPart
	for _, part := range parts {
		mapped = append(mapped, contracts.DayPart{OffsetMilliseconds: milliseconds(part.Offset), Theme: part.Theme, SceneryKey: part.SceneryKey})
	}
	return mapped
}

func toDayParts(parts []contracts.DayPart) []show.DayPart {
	var mapped []show.DayPart
	for _, part := range parts {
		mapped = append(mapped, show.DayPart{Offset: fromMilliseconds(part.OffsetMilliseconds), Theme: part.Theme, SceneryKey: part.SceneryKey})
	}
	return mapped
}

func Performance(performance show.Performance) contracts.Performance {
	lighting := make([]contracts.LightingCue, len(performance.Lighting))
	for index, cue := range performance.Lighting {
		lighting[index] = contracts.LightingCue{AtMilliseconds: milliseconds(cue.At), Colors: cue.Colors, Intensity: cue.Intensity, PulseMilliseconds: milliseconds(cue.Pulse)}
	}
	source := contracts.Source{
		Kind: string(performance.Source.Kind), VideoID: performance.Source.VideoID, URL: performance.Source.URL,
		VoiceTrackURL: performance.Source.VoiceTrackURL, ArrangementKey: performance.Source.ArrangementKey,
		Provider: performance.Source.Provider, TrackID: performance.Source.TrackID,
	}
	if performance.Source.Kind == show.SourceYouTube {
		start := milliseconds(performance.Source.StartAt)
		source.StartMilliseconds = &start
	}
	return contracts.Performance{
		Title: performance.Title, Artist: performance.Artist, SingerKey: string(performance.Singer), CostumeKey: performance.Costume, GenreKey: string(performance.Genre), Source: source, BeatsPerMinute: performance.Tempo(),
		FallbackStagingMode: string(show.StagingBandInterlude), Lighting: lighting,
	}
}

func ToPerformance(performance contracts.Performance) show.Performance {
	lighting := make([]show.LightingCue, len(performance.Lighting))
	for index, cue := range performance.Lighting {
		lighting[index] = show.LightingCue{At: fromMilliseconds(cue.AtMilliseconds), Colors: cue.Colors, Intensity: cue.Intensity, Pulse: fromMilliseconds(cue.PulseMilliseconds)}
	}
	source := show.Source{
		Kind: show.SourceKind(performance.Source.Kind), VideoID: performance.Source.VideoID, URL: performance.Source.URL,
		VoiceTrackURL: performance.Source.VoiceTrackURL, ArrangementKey: performance.Source.ArrangementKey,
		Provider: performance.Source.Provider, TrackID: performance.Source.TrackID,
	}
	if performance.Source.StartMilliseconds != nil {
		source.StartAt = fromMilliseconds(*performance.Source.StartMilliseconds)
	}
	return show.Performance{Title: performance.Title, Artist: performance.Artist, Singer: show.Singer(performance.SingerKey), Costume: performance.CostumeKey, Genre: show.Genre(performance.GenreKey), Source: source, BeatsPerMinute: performance.BeatsPerMinute, Lighting: lighting}
}

func Cue(cue show.Cue) contracts.StageCue {
	mapped := contracts.StageCue{Order: cue.Order, SceneryKey: cue.SceneryKey, Theme: cue.Theme, Current: cueSegment(cue.Current)}
	if cue.Next != nil {
		next := cueSegment(*cue.Next)
		mapped.Next = &next
	}
	return mapped
}

func cueSegment(segment show.CueSegment) contracts.CueSegment {
	mapped := contracts.CueSegment{
		SegmentID: segment.SegmentID, Kind: string(segment.Kind), StartsAtMilliseconds: segment.StartsAt.UnixMilli(),
		PerformanceID: segment.PerformanceID, StagingMode: string(segment.StagingMode), SingerKey: string(segment.Singer), CostumeKey: segment.Costume, Caption: segment.Caption,
		EncoreShare: segment.EncoreShare,
	}
	if !segment.EndsAt.IsZero() {
		endsAt := segment.EndsAt.UnixMilli()
		mapped.EndsAtMilliseconds = &endsAt
	}
	return mapped
}

func Content(timeline show.Timeline) contracts.StageContent {
	return contracts.StageContent{
		ShowID: timeline.ShowID, Title: timeline.Title, Mode: contracts.ShowMode(timeline.Mode),
		Scenes: mapValues(timeline.Scenes, scene), Performances: mapValues(timeline.Performances, Performance),
	}
}

func scene(value show.Scene) contracts.Scene {
	return contracts.Scene{
		Weather: contracts.Weather{Kind: value.WeatherKind, Intensity: value.WeatherIntensity},
		Moon:    contracts.Moon{Phase: value.MoonPhase, Altitude: value.MoonAltitude},
		BandKey: value.BandKey, CostumeKey: value.CostumeKey, FlowerKey: value.FlowerKey, AmbienceKey: value.AmbienceKey,
		AccentColor: value.AccentColor, CrowdSeed: value.CrowdSeed,
	}
}

func toScene(value contracts.Scene) show.Scene {
	return show.Scene{
		WeatherKind: value.Weather.Kind, WeatherIntensity: value.Weather.Intensity,
		MoonPhase: value.Moon.Phase, MoonAltitude: value.Moon.Altitude,
		BandKey: value.BandKey, CostumeKey: value.CostumeKey, FlowerKey: value.FlowerKey, AmbienceKey: value.AmbienceKey,
		AccentColor: value.AccentColor, CrowdSeed: value.CrowdSeed,
	}
}

func Table(table seating.Table) contracts.TableState {
	return contracts.TableState{
		ShowID: table.ShowID, TableID: table.ID, Revision: table.Revision, TableNumber: table.Number,
		Position: string(table.Position), AreaID: table.AreaID, Seats: Seats(table.Seats),
	}
}

func Seats(seats []seating.Seat) []contracts.Seat {
	mapped := make([]contracts.Seat, len(seats))
	for index, seat := range seats {
		mapped[index] = contracts.Seat{ChairNumber: seat.ChairNumber, GuestID: seat.GuestID, DisplayName: seat.DisplayName}
	}
	return mapped
}

func Moderation(state moderation.State) contracts.ModerationState {
	mutedUntil := int64(0)
	if !state.MutedUntil.IsZero() {
		mutedUntil = state.MutedUntil.UnixMilli()
	}
	return contracts.ModerationState{
		GuestID: state.GuestID, Revision: state.Revision, MutedUntilMilliseconds: mutedUntil,
		BlockedGuestIDs: append([]string{}, state.BlockedGuestIDs...),
	}
}

func mapValues[From, To any](values map[string]From, convert func(From) To) map[string]To {
	mapped := make(map[string]To, len(values))
	for key, value := range values {
		mapped[key] = convert(value)
	}
	return mapped
}
