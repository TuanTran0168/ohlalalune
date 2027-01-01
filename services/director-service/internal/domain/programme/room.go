package programme

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// RoomDraft is what a person chooses for a room that is open around the clock.
type RoomDraft struct {
	Title       string
	SceneryKeys []string
	Look        scene.Look
	Songs       []DraftSong // the order is decided by Plan
	// IsByHour lets the music follow DayParts, which are kept while it is off.
	IsByHour bool
	DayParts []DayPart
}

// Opening is the moment from which a room plays what is planned.
type Opening struct {
	Now time.Time
	// Song is on stage since SongStartedAt, and stays there when the room still has it.
	Song          *show.Source
	SongStartedAt time.Time
}

const (
	maximumRoomSongs = 50
	roomPause        = 8 * time.Second
	// A round is long enough that nobody hears its order twice in one evening,
	// and short enough to be sent to everybody at once.
	wantedRound                 = 6 * time.Hour
	maximumSongsPerRound        = 240
	roomSongKey                 = "room-song-%d"
	roomSeedStream       uint64 = 24
)

var ErrSongTwice = errors.New("a song is in the room twice")

func (draft RoomDraft) asEvening() Draft {
	return Draft{Title: draft.Title, SceneryKeys: draft.SceneryKeys, Songs: draft.Songs}
}

func (draft RoomDraft) RecordingIDs() []string { return draft.asEvening().RecordingIDs() }

// Plan puts the songs in an order that can go on for months.
func (draft RoomDraft) Plan(seed int64, recordings map[string]recording.Recording, opening Opening) (Programme, error) {
	if err := draft.check(); err != nil {
		return Programme{}, fmt.Errorf("%w: %w", ErrInvalidDraft, err)
	}
	plan := Programme{Title: draft.Title, Mode: show.ModeLoop, SceneryKeys: draft.SceneryKeys, Look: draft.Look, Seed: seed, StartsAt: opening.Now, RecordingIDs: draft.RecordingIDs()}
	artists, pass := make([]string, len(draft.Songs)), time.Duration(0)
	for index, song := range draft.Songs {
		performance, err := song.performance(recordings)
		if err != nil {
			return Programme{}, fmt.Errorf("%w: song %d: %w", ErrInvalidDraft, index+1, err)
		}
		artists[index], pass = performance.Artist, pass+performance.Duration+roomPause
		plan.Performances = append(plan.Performances, PlannedPerformance{Key: fmt.Sprintf(roomSongKey, index), Mood: song.Mood, Performance: performance})
	}
	if draft.IsByHour {
		return draft.planDay(plan, opening)
	}
	order := arrange(artists, passesFor(len(artists), pass), rand.New(rand.NewPCG(uint64(seed), roomSeedStream)))
	previous := order[len(order)-1]
	for _, index := range order {
		// Each pause comes before its song, so the singer has time to walk on.
		plan.RunningOrder = append(plan.RunningOrder,
			PlannedSegment{Kind: show.SegmentInterlude, Duration: roomPause, Caption: draft.Songs[previous].CaptionAfter},
			PlannedSegment{Kind: show.SegmentSong, SongKey: plan.Performances[index].Key, StagingMode: draft.Songs[index].StagingMode})
		previous = index
	}
	return plan, nil
}

func (draft RoomDraft) planDay(plan Programme, opening Opening) (Programme, error) {
	songs, openingKey := make([]DaySong, len(draft.Songs)), ""
	for index, song := range draft.Songs {
		planned := plan.Performances[index]
		songs[index] = DaySong{Key: planned.Key, StagingMode: song.StagingMode, CaptionAfter: song.CaptionAfter}
		if opening.Song != nil && planned.Source == *opening.Song {
			openingKey, plan.StartsAt = planned.Key, opening.SongStartedAt
		}
	}
	day, err := plan.ByHour(draft.DayParts, songs, openingKey)
	if err != nil {
		return Programme{}, fmt.Errorf("%w: %w", ErrInvalidDraft, err)
	}
	return day, nil
}

func (draft RoomDraft) check() error {
	if len(draft.DayParts) > maximumDayParts {
		return fmt.Errorf("a day has up to %d parts", maximumDayParts)
	}
	if len(draft.Songs) == 0 || len(draft.Songs) > maximumRoomSongs {
		return fmt.Errorf("a room has 1 to %d songs", maximumRoomSongs)
	}
	known := map[string]bool{}
	for _, song := range draft.Songs {
		source := strings.Join([]string{song.RecordingID, song.ArrangementKey, song.VideoID, song.Provider, song.TrackID}, "/")
		if known[source] {
			return ErrSongTwice
		}
		known[source] = true
	}
	return draft.asEvening().checkTexts()
}

func passesFor(songs int, pass time.Duration) int {
	wanted := int((wantedRound + pass - 1) / pass)
	return max(1, min(wanted, maximumSongsPerRound/songs))
}

// arrange returns which song comes when. Every pass has each song once. The
// songs are split into two halves that never mix: however each half is
// shuffled, at least the whole other half is heard before a song returns. This
// also holds where the end of the round meets its beginning.
func arrange(artists []string, passes int, random *rand.Rand) []int {
	songs := random.Perm(len(artists))
	halves := [][]int{songs[:len(songs)/2], songs[len(songs)/2:]}
	order := make([]int, 0, len(songs)*passes)
	for range passes {
		for _, half := range halves {
			order = appendShuffled(order, half, artists, random)
		}
	}
	return order
}

// appendShuffled avoids two songs of one artist in a row as long as it can.
func appendShuffled(order, songs []int, artists []string, random *rand.Rand) []int {
	remaining := slices.Clone(songs)
	random.Shuffle(len(remaining), func(one, other int) { remaining[one], remaining[other] = remaining[other], remaining[one] })
	for len(remaining) > 0 {
		chosen := 0
		if len(order) > 0 {
			last := artists[order[len(order)-1]]
			chosen = max(0, slices.IndexFunc(remaining, func(song int) bool { return artists[song] != last }))
		}
		order = append(order, remaining[chosen])
		remaining = slices.Delete(remaining, chosen, chosen+1)
	}
	return order
}
