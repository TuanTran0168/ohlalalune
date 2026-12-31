package programme

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

var threeParts = []DayPart{
	{StartsAt: 18 * time.Hour, Theme: "Evening", Genres: []show.Genre{show.GenreBallad}, SceneryKey: "velvet_room"},
	{StartsAt: 23 * time.Hour, Theme: "Late", Genres: []show.Genre{show.GenreJazz}, SceneryKey: "jazz_cellar"},
	{StartsAt: 6 * time.Hour, Theme: "Morning", Genres: []show.Genre{show.GenreFolk, show.GenreWaltz}, SceneryKey: "cloud_garden"},
}

// byHour has six songs of each kind, from two to seven and a half minutes long.
func byHour() (RoomDraft, map[string]recording.Recording) {
	draft := RoomDraft{Title: "The clock", SceneryKeys: []string{"velvet_room"}, IsByHour: true, DayParts: threeParts}
	shelf := map[string]recording.Recording{}
	for index := range 24 {
		key := fmt.Sprintf("recording-%d", index)
		file := ready(recording.Audio, key)
		file.Published.Duration = 2*time.Minute + time.Duration(index)*14_437*time.Millisecond
		shelf[key] = file
		genre := []show.Genre{show.GenreBallad, show.GenreJazz, show.GenreFolk, show.GenreWaltz}[index%4]
		draft.Songs = append(draft.Songs, DraftSong{RecordingID: key, Mood: scene.MoodWarm, Genre: genre, CaptionAfter: "after " + key})
	}
	return draft, shelf
}

func inVietnam(hour, minute, second int) time.Time {
	return time.Date(2026, 12, 31, hour, minute, second, 0, houseZone)
}

func openedAt(t *testing.T, draft RoomDraft, shelf map[string]recording.Recording, opening Opening) show.Timeline {
	t.Helper()
	plan, err := draft.Plan(7, shelf, opening)
	if err != nil {
		t.Fatal(err)
	}
	evening, err := Compile(plan, counter())
	if err != nil {
		t.Fatal(err)
	}
	return evening.Timeline
}

func TestEveryHourHasItsMusicEveryDay(t *testing.T) {
	draft, shelf := byHour()
	suits := map[string][]show.Genre{}
	for _, part := range threeParts {
		suits[part.Theme] = part.Genres
	}
	for _, opened := range []time.Time{inVietnam(14, 20, 5), inVietnam(18, 0, 0), inVietnam(17, 59, 0), inVietnam(0, 0, 0), inVietnam(5, 58, 30), inVietnam(23, 0, 1)} {
		timeline := openedAt(t, draft, shelf, Opening{Now: opened})
		if timeline.TotalDuration() != 24*time.Hour {
			t.Fatalf("opened at %v: a round lasts %v", opened, timeline.TotalDuration())
		}
		for _, days := range []int{1, 2, 200} {
			midnight := time.Date(2026, 12, 31+days, 0, 0, 0, 0, houseZone)
			for hour, theme := range map[int]string{18: "Evening", 23: "Late", 6: "Morning"} {
				begins := midnight.Add(time.Duration(hour) * time.Hour)
				// No song fits between the opening of the room and an hour close to it.
				before := begins.Sub(opened) % (24 * time.Hour)
				isClose := before > 0 && (before < 5*time.Minute || before > 24*time.Hour-5*time.Minute)
				cue := timeline.Resolve(begins)
				if !isClose && (cue.Theme != theme || cue.Current.Kind != show.SegmentInterlude || !cue.Current.StartsAt.Equal(begins)) {
					t.Errorf("opened at %v: at %v it is %q with %+v", opened, begins, cue.Theme, cue.Current)
				}
			}
		}
		for _, segment := range timeline.Segments {
			cue := timeline.Resolve(opened.Add(segment.Offset))
			song, isSong := timeline.Performances[cue.Current.PerformanceID]
			if isSong && !contains(suits[cue.Theme], song.Genre) {
				t.Errorf("%s is played in part %q", song.Genre, cue.Theme)
			}
			if segment.Kind == show.SegmentInterlude && segment.Duration > time.Minute {
				t.Errorf("opened at %v: %v of silence in part %q", opened, segment.Duration, cue.Theme)
			}
		}
	}
}

func contains(genres []show.Genre, genre show.Genre) bool {
	for _, known := range genres {
		if known == genre {
			return true
		}
	}
	return false
}

func TestTheSameSongIsNotHeardTwiceInARow(t *testing.T) {
	draft, shelf := byHour()
	timeline := openedAt(t, draft, shelf, Opening{Now: inVietnam(14, 20, 0)})
	last := ""
	for range 2 { // also where one day meets the next
		for _, segment := range timeline.Segments {
			if segment.Kind != show.SegmentSong {
				continue
			}
			if segment.PerformanceID == last {
				t.Errorf("song %s comes twice in a row", last)
			}
			last = segment.PerformanceID
		}
	}
}

func TestTheSongOnStageOpensTheDay(t *testing.T) {
	draft, shelf := byHour()
	onStage, startedAt := draft.Songs[1], inVietnam(17, 58, 0)
	performance, err := onStage.performance(shelf)
	if err != nil {
		t.Fatal(err)
	}
	timeline := openedAt(t, draft, shelf, Opening{Now: startedAt.Add(time.Minute), Song: &performance.Source, SongStartedAt: startedAt})
	first := timeline.Segments[0]
	if !timeline.StartsAt.Equal(startedAt) || first.Kind != show.SegmentSong || timeline.Performances[first.PerformanceID].Title != performance.Title {
		t.Fatalf("the day begins at %v with %+v", timeline.StartsAt, first)
	}
	if last := timeline.Segments[len(timeline.Segments)-1]; timeline.TotalDuration() != 24*time.Hour || last.Kind != show.SegmentInterlude {
		t.Errorf("%v, and before the first song comes again there is a %s", timeline.TotalDuration(), last.Kind)
	}
	// It is longer than what is left of its part, so the next one waits for its end.
	if evening := timeline.DayParts[1]; evening.Theme != "Evening" || evening.Offset != first.Duration {
		t.Errorf("the evening begins %v after a song of %v", evening.Offset, first.Duration)
	}
	// A song that is not in the room any more cannot open it.
	now := startedAt.Add(time.Minute)
	anew := openedAt(t, draft, shelf, Opening{Now: now, Song: &show.Source{URL: "/media/gone"}, SongStartedAt: startedAt})
	if !anew.StartsAt.Equal(now) || anew.Segments[0].Kind != show.SegmentInterlude {
		t.Errorf("without the song the day begins at %v with %+v", anew.StartsAt, anew.Segments[0])
	}
}

func TestADayWithOnePart(t *testing.T) {
	draft, shelf := byHour()
	draft.DayParts = threeParts[:1]
	timeline := openedAt(t, draft, shelf, Opening{Now: inVietnam(9, 0, 0)})
	if len(timeline.DayParts) != 1 || timeline.TotalDuration() != 24*time.Hour {
		t.Errorf("%v in %v", timeline.DayParts, timeline.TotalDuration())
	}
}

func TestADayThatCannotBePlayed(t *testing.T) {
	for name, spoil := range map[string]func(*RoomDraft){
		"no parts":              func(draft *RoomDraft) { draft.DayParts = nil },
		"half an hour":          func(draft *RoomDraft) { draft.DayParts[1].StartsAt = 18*time.Hour + 30*time.Minute },
		"no name":               func(draft *RoomDraft) { draft.DayParts[0].Theme = " " },
		"nothing to play":       func(draft *RoomDraft) { draft.DayParts[0].Genres = []show.Genre{show.GenreBolero} },
		"an unknown genre":      func(draft *RoomDraft) { draft.DayParts[0].Genres = []show.Genre{"noise"} },
		"the twenty-fifth hour": func(draft *RoomDraft) { draft.DayParts[0].StartsAt = 25 * time.Hour },
	} {
		draft, shelf := byHour()
		draft.DayParts = append([]DayPart{}, threeParts...)
		spoil(&draft)
		if _, err := draft.Plan(1, shelf, Opening{Now: inVietnam(9, 0, 0)}); !errors.Is(err, ErrInvalidDraft) {
			t.Errorf("%s: %v", name, err)
		}
		draft.IsByHour = false
		if _, err := draft.Plan(1, shelf, Opening{}); err != nil {
			t.Errorf("%s: what is switched off must not stop the room: %v", name, err)
		}
	}
	draft, shelf := byHour()
	for key, file := range shelf {
		file.Published.Duration = 30 * time.Second
		shelf[key] = file
	}
	if _, err := draft.Plan(1, shelf, Opening{Now: inVietnam(9, 0, 0)}); !errors.Is(err, ErrInvalidDraft) {
		t.Errorf("songs that are too short: %v", err)
	}
}
