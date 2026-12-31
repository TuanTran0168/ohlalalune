package programme

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func roomOf(songs int) (RoomDraft, map[string]recording.Recording) {
	draft, shelf := RoomDraft{Title: "Late jazz", SceneryKeys: []string{"jazz_cellar", "velvet_room"}}, map[string]recording.Recording{}
	for index := range songs {
		key := fmt.Sprintf("recording-%d", index)
		shelf[key] = ready(recording.Audio, key)
		draft.Songs = append(draft.Songs, DraftSong{RecordingID: key, Mood: scene.MoodWarm, CaptionAfter: "after " + key})
	}
	return draft, shelf
}

// The round is a circle, so the distance is also measured across its end.
func TestASongNeverComesBackTooSoon(t *testing.T) {
	for songs := 1; songs <= maximumRoomSongs; songs++ {
		for seed := range uint64(20) {
			const passes = 4
			order := arrange(make([]string, songs), passes, rand.New(rand.NewPCG(seed, 0)))
			if len(order) != songs*passes {
				t.Fatalf("%d songs: %d in the round", songs, len(order))
			}
			lastAt, count := map[int]int{}, map[int]int{}
			for position := range 2 * len(order) {
				song := order[position%len(order)]
				if before, isKnown := lastAt[song]; isKnown && position-before-1 < songs/2 {
					t.Fatalf("%d songs, seed %d: song %d comes back after %d others: %v", songs, seed, song, position-before-1, order)
				}
				lastAt[song] = position
				count[song]++
			}
			for song, times := range count {
				if times != 2*passes {
					t.Fatalf("%d songs: song %d is played %d times", songs, song, times)
				}
			}
		}
	}
}

func TestAnArtistRestsBetweenTwoSongs(t *testing.T) {
	artists := []string{"An", "An", "An", "Binh", "Binh", "Chi", "Chi", "Dung", "Dung", "Giang"}
	neighbours, positions := 0, 0
	for seed := range uint64(200) {
		order := arrange(artists, 3, rand.New(rand.NewPCG(seed, 0)))
		for index := range order[1:] {
			positions++
			if artists[order[index]] == artists[order[index+1]] {
				neighbours++
			}
		}
	}
	// A plain shuffle puts them side by side about every eighth time.
	if share := float64(neighbours) / float64(positions); share > 0.05 {
		t.Errorf("%.1f%% of the songs follow one of the same artist", 100*share)
	}
}

func TestARoomGoesOnForHours(t *testing.T) {
	for _, songs := range []int{1, 2, 7, maximumRoomSongs} {
		draft, shelf := roomOf(songs)
		plan, err := draft.Plan(7, shelf, Opening{})
		if err != nil {
			t.Fatal(err)
		}
		again, _ := draft.Plan(7, shelf, Opening{})
		if !slices.Equal(plan.RunningOrder, again.RunningOrder) {
			t.Error("the same seed must give the same order")
		}
		evening, err := Compile(plan, counter())
		if err != nil {
			t.Fatal(err)
		}
		timeline := evening.Timeline
		if timeline.Mode != show.ModeLoop || len(timeline.Performances) != songs || timeline.TotalDuration() < wantedRound {
			t.Errorf("%d songs: %s, %d performances, %v", songs, timeline.Mode, len(timeline.Performances), timeline.TotalDuration())
		}
		for index := 1; index < len(timeline.Segments)-1; index += 2 {
			sung, pause := timeline.Performances[timeline.Segments[index].PerformanceID], timeline.Segments[index+1]
			if want := "after " + sung.Source.URL[len(publishedAddress):len(sung.Source.URL)-len(".file")]; pause.Caption != want || pause.Kind != show.SegmentInterlude {
				t.Fatalf("after %q the room reads %q", sung.Title, pause.Caption)
			}
		}
	}
}

func TestARoomThatCannotBeOpened(t *testing.T) {
	full, shelf := roomOf(maximumRoomSongs + 1)
	if _, err := full.Plan(1, shelf, Opening{}); !errors.Is(err, ErrInvalidDraft) {
		t.Errorf("too many songs: %v", err)
	}
	draft, shelf := roomOf(2)
	draft.Songs = append(draft.Songs, draft.Songs[0])
	if _, err := draft.Plan(1, shelf, Opening{}); !errors.Is(err, ErrSongTwice) {
		t.Errorf("a song twice: %v", err)
	}
	empty := RoomDraft{Title: "Nothing", SceneryKeys: []string{"velvet_room"}}
	if _, err := empty.Plan(1, nil, Opening{}); !errors.Is(err, ErrInvalidDraft) {
		t.Errorf("no song: %v", err)
	}
	unknown, _ := roomOf(1)
	if _, err := unknown.Plan(1, nil, Opening{}); !errors.Is(err, recording.ErrNotReady) {
		t.Errorf("an unknown recording: %v", err)
	}
	short := passesFor(3, 30*time.Second)
	if short*3 > maximumSongsPerRound {
		t.Errorf("%d passes of 3 songs are too much to send", short)
	}
}
