package contractmapping

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	moods "github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/theme"
)

// The Rust realtime service runs the same cases. Together they prove that both
// services answer "what is on stage right now" in the same way.
func TestTimelineResolutionMatchesTheSharedCases(t *testing.T) {
	paths, err := filepath.Glob("../../../../../contracts/fixtures/timeline/*.json")
	if err != nil || len(paths) == 0 {
		t.Fatalf("no shared cases found: %v", err)
	}
	for _, path := range paths {
		body, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		var document struct {
			Timeline contracts.Timeline `json:"timeline"`
			Cases    []struct {
				Name            string             `json:"name"`
				NowMilliseconds int64              `json:"nowMilliseconds"`
				Expected        contracts.StageCue `json:"expected"`
			} `json:"cases"`
		}
		if err := json.Unmarshal(body, &document); err != nil {
			t.Fatal(err)
		}
		timeline := ToTimeline(document.Timeline)
		if back := Timeline(timeline); !reflect.DeepEqual(back, document.Timeline) {
			t.Errorf("%s: the timeline changed on its way through the domain", path)
		}
		for _, testCase := range document.Cases {
			t.Run(filepath.Base(path)+"/"+testCase.Name, func(t *testing.T) {
				got := Cue(timeline.Resolve(time.UnixMilli(testCase.NowMilliseconds)))
				if !reflect.DeepEqual(got, testCase.Expected) {
					gotText, _ := json.Marshal(got)
					expectedText, _ := json.Marshal(testCase.Expected)
					t.Errorf("\ngot      %s\nexpected %s", gotText, expectedText)
				}
			})
		}
	}
}

func TestTheGenresAreThoseOfTheContracts(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/genres.json")
	if err != nil {
		t.Fatal(err)
	}
	var catalogue struct {
		Genres     []struct{ Key show.Genre }
		HouseTunes map[string]show.Genre
	}
	if err := json.Unmarshal(body, &catalogue); err != nil {
		t.Fatal(err)
	}
	keys := []show.Genre{}
	for _, genre := range catalogue.Genres {
		keys = append(keys, genre.Key)
	}
	if !slices.Equal(keys, show.Genres) {
		t.Errorf("the contracts have %v, the domain has %v", keys, show.Genres)
	}
	for _, key := range show.ArrangementKeys() {
		if tune, _ := show.FindHouseTune(key); tune.Genre == "" || tune.Genre != catalogue.HouseTunes[key] {
			t.Errorf("%s is %q in the contracts and %q in the domain", key, catalogue.HouseTunes[key], tune.Genre)
		}
	}
}

func TestTheSingersAreThoseOfTheContracts(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/singers.json")
	if err != nil {
		t.Fatal(err)
	}
	var catalogue struct{ Singers []struct{ Key show.Singer } }
	if err := json.Unmarshal(body, &catalogue); err != nil {
		t.Fatal(err)
	}
	keys := []show.Singer{}
	for _, singer := range catalogue.Singers {
		keys = append(keys, singer.Key)
	}
	if !slices.Equal(keys, show.Singers) {
		t.Errorf("the contracts have %v, the domain has %v", keys, show.Singers)
	}
}

func TestTheThemesAreThoseOfTheContracts(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/themes.json")
	if err != nil {
		t.Fatal(err)
	}
	var catalogue struct{ Themes []struct{ Key theme.Key } }
	if err := json.Unmarshal(body, &catalogue); err != nil {
		t.Fatal(err)
	}
	keys := make([]theme.Key, len(catalogue.Themes))
	for index, offered := range catalogue.Themes {
		keys[index] = offered.Key
	}
	if !slices.Equal(keys, theme.EveryKey) {
		t.Errorf("the contracts have %v, the domain has %v", keys, theme.EveryKey)
	}
}

func TestTheLooksOfTheStageAreThoseOfTheContracts(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/stage-looks.json")
	if err != nil {
		t.Fatal(err)
	}
	type choice struct {
		Key      string
		NeedsSky bool
	}
	var catalogue struct{ Bands, Costumes, Weathers, Flowers []choice }
	if err := json.Unmarshal(body, &catalogue); err != nil {
		t.Fatal(err)
	}
	keysOf := func(choices []choice) []string {
		keys := make([]string, len(choices))
		for index, choice := range choices {
			keys[index] = choice.Key
		}
		return keys
	}
	weathers := make([]choice, len(moods.Weathers))
	for index, weather := range moods.Weathers {
		weathers[index] = choice{Key: weather.Kind, NeedsSky: weather.NeedsSky}
	}
	if !slices.Equal(keysOf(catalogue.Bands), moods.Bands) || !slices.Equal(keysOf(catalogue.Costumes), moods.Costumes) ||
		!slices.Equal(keysOf(catalogue.Flowers), moods.Flowers) || !slices.Equal(catalogue.Weathers, weathers) {
		t.Errorf("the domain does not offer what the contracts have: %+v", catalogue)
	}
}

func TestTheDirectorKnowsWhereThereIsASky(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/sceneries.json")
	if err != nil {
		t.Fatal(err)
	}
	var catalogue struct {
		Sceneries []struct {
			Key       string
			IsOutdoor bool
		}
	}
	if err := json.Unmarshal(body, &catalogue); err != nil || len(catalogue.Sceneries) != len(moods.Keys()) {
		t.Fatalf("%v, %d sceneries", err, len(catalogue.Sceneries))
	}
	for _, scenery := range catalogue.Sceneries {
		if moods.IsOutdoor(scenery.Key) != scenery.IsOutdoor {
			t.Errorf("%s: the contracts say isOutdoor %v", scenery.Key, scenery.IsOutdoor)
		}
	}
}

// Kafka refuses a message of more than a megabyte, so the longest day has to fit.
func TestTheLongestDayFitsIntoOneMessage(t *testing.T) {
	const (
		largestMessage = 1_000_000
		songs          = 50
		// A little longer than what gives the most songs that a day may have.
		length = 80 * time.Second
	)
	longest := strings.Repeat("ở", 160)
	draft := programme.RoomDraft{Title: "The longest day", SceneryKeys: []string{"velvet_room"}, IsByHour: true}
	for hour := range 8 {
		draft.DayParts = append(draft.DayParts, programme.DayPart{StartsAt: time.Duration(hour) * 3 * time.Hour, Theme: longest[:120], Genres: []show.Genre{show.GenreJazz}, SceneryKey: "jazz_cellar"})
	}
	for index := range songs {
		draft.Songs = append(draft.Songs, programme.DraftSong{
			VideoID: fmt.Sprintf("video-%05d", index), Title: longest, Artist: longest, Duration: length, Genre: show.GenreJazz, Mood: moods.MoodLively, CaptionAfter: longest,
		})
	}
	plan, err := draft.Plan(1, nil, programme.Opening{Now: time.Now()})
	if err != nil {
		t.Fatal(err)
	}
	evening, err := programme.Compile(plan, uuid.NewString)
	if err != nil {
		t.Fatal(err)
	}
	body, err := json.Marshal(Timeline(evening.Timeline))
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("%d segments, %d bytes", len(evening.Timeline.Segments), len(body))
	if len(body) > largestMessage {
		t.Errorf("%d bytes are too many", len(body))
	}
}
