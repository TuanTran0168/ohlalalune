package programme

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// Draft is what a person chooses for an evening. The rest of the running order,
// from the lights going down to the goodbye, is the same every time.
type Draft struct {
	Title          string
	SceneryKeys    []string
	Look           scene.Look
	OpeningCaption string
	ClosingCaption string
	Songs          []DraftSong
	// Encore is kept secret until the room asks for it.
	Encore *DraftSong
}

// DraftSong names its song in exactly one of the ways of songSources.
type DraftSong struct {
	RecordingID    string
	ArrangementKey string
	VideoID        string // on YouTube
	Provider       string // of a track that plays in the player of another place
	TrackID        string
	Title          string // a recording has its own
	Artist         string
	Duration       time.Duration // of a video or a track, or how long the band plays; a recording has its own
	Tempo          show.Tempo    // of a tune of the house band
	Singer         show.Singer
	Genre          show.Genre // a tune of the house band has its own
	Mood           scene.Mood
	StagingMode    show.StagingMode
	CaptionAfter   string // is on screen until the next song
}

const (
	maximumSongs     = 20
	longestTitle     = 120
	longestCaption   = 160
	houseSongLength  = 90 * time.Second
	doorsOpenBefore  = 20 * time.Minute
	draftSongKey     = "song-%d"
	draftEncoreKey   = "encore"
	publishedAddress = "/media/"
)

// ErrInvalidDraft wraps everything that is wrong with what a person planned.
var ErrInvalidDraft = errors.New("this cannot be performed")

// RecordingIDs names every recording once.
func (draft Draft) RecordingIDs() []string {
	known, identifiers := map[string]bool{}, []string{}
	for _, song := range draft.all() {
		if song.RecordingID != "" && !known[song.RecordingID] {
			known[song.RecordingID] = true
			identifiers = append(identifiers, song.RecordingID)
		}
	}
	return identifiers
}

func (draft Draft) all() []DraftSong {
	if draft.Encore == nil {
		return draft.Songs
	}
	return append(slices.Clone(draft.Songs), *draft.Encore)
}

// Plan puts the evening together. The recordings are looked up by identifier.
func (draft Draft) Plan(seed int64, recordings map[string]recording.Recording) (Programme, error) {
	if err := draft.check(); err != nil {
		return Programme{}, fmt.Errorf("%w: %w", ErrInvalidDraft, err)
	}
	plan := Programme{
		Title: draft.Title, Mode: show.ModeOnce, SceneryKeys: draft.SceneryKeys, Look: draft.Look, Seed: seed, DoorsOpenBefore: doorsOpenBefore, RecordingIDs: draft.RecordingIDs(),
		RunningOrder: []PlannedSegment{{Kind: show.SegmentBlackout}, {Kind: show.SegmentWalkOn, Caption: draft.OpeningCaption}},
	}
	for index, song := range draft.Songs {
		performance, err := song.performance(recordings)
		if err != nil {
			return Programme{}, fmt.Errorf("%w: song %d: %w", ErrInvalidDraft, index+1, err)
		}
		if index > 0 {
			plan.RunningOrder = append(plan.RunningOrder, PlannedSegment{Kind: show.SegmentInterlude, Caption: draft.Songs[index-1].CaptionAfter})
		}
		key := fmt.Sprintf(draftSongKey, index+1)
		plan.Performances = append(plan.Performances, PlannedPerformance{Key: key, Mood: song.Mood, Performance: performance})
		plan.RunningOrder = append(plan.RunningOrder, PlannedSegment{Kind: show.SegmentSong, SongKey: key, StagingMode: song.StagingMode})
	}
	plan.RunningOrder = append(plan.RunningOrder, PlannedSegment{Kind: show.SegmentFinale, Caption: draft.ClosingCaption})
	if draft.Encore != nil {
		performance, err := draft.Encore.performance(recordings)
		if err != nil {
			return Programme{}, fmt.Errorf("%w: encore: %w", ErrInvalidDraft, err)
		}
		plan.Performances = append(plan.Performances, PlannedPerformance{Key: draftEncoreKey, Mood: draft.Encore.Mood, Performance: performance})
		plan.Encore = &PlannedEncore{SongKey: draftEncoreKey, StagingMode: draft.Encore.StagingMode}
	}
	return plan, nil
}

func (draft Draft) check() error {
	if len(draft.Songs) == 0 || len(draft.Songs) > maximumSongs {
		return fmt.Errorf("an evening has 1 to %d songs", maximumSongs)
	}
	return draft.checkTexts()
}

func (draft Draft) checkTexts() error {
	if strings.TrimSpace(draft.Title) == "" || utf8.RuneCountInString(draft.Title) > longestTitle {
		return errors.New("the title is missing or too long")
	}
	texts := []string{draft.OpeningCaption, draft.ClosingCaption}
	for _, song := range draft.all() {
		texts = append(texts, song.CaptionAfter, song.Title, song.Artist)
	}
	for _, text := range texts {
		if utf8.RuneCountInString(text) > longestCaption {
			return errors.New("a text is too long to be read on stage")
		}
	}
	return nil
}

// PublishedURL is on the address of the lounge itself. Another one would not let
// the browser draw a video into the room or listen to its sound.
func PublishedURL(key string) string { return publishedAddress + key }
