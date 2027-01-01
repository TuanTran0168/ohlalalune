package postgres

import (
	"slices"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/cache"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

type namedSong struct{ title, artist string }

func showThatSings(t *testing.T, mode show.Mode, startsAt time.Time, songs ...namedSong) show.Timeline {
	t.Helper()
	plan := programme.Programme{Title: "A room", Mode: mode, SceneryKeys: []string{"velvet_room"}, StartsAt: startsAt}
	for _, song := range songs {
		address := newSong()
		plan.Performances = append(plan.Performances, programme.PlannedPerformance{Key: address, Mood: scene.MoodWarm, Performance: show.Performance{
			Title: song.title, Artist: song.artist, RightsNote: "Our own", Duration: 3 * time.Minute, Source: show.Source{Kind: show.SourceLicensedAudio, URL: address},
		}})
		plan.RunningOrder = append(plan.RunningOrder, programme.PlannedSegment{Kind: show.SegmentSong, SongKey: address})
	}
	timeline, err := application.ImportProgramme{Work: work(), Identifiers: identifiers}.Execute(t.Context(), plan)
	if err != nil {
		t.Fatal(err)
	}
	return timeline
}

func songsFound(t *testing.T, now time.Time, words string) []application.SongWithPlaces {
	t.Helper()
	search := application.SongSearch{Index: work().Direct().Songs, Shows: cache.NewShows(work().Direct().Shows), Clock: stubClock{now}}
	found, err := search.Find(t.Context(), words)
	if err != nil {
		t.Fatal(err)
	}
	return found
}

func titlesOf(found []application.SongWithPlaces) []string {
	titles := make([]string, len(found))
	for index, song := range found {
		titles[index] = song.Title
	}
	return titles
}

func TestASongIsFoundByWhatSomebodyTypesInAHurry(t *testing.T) {
	now := moment()
	// Nobody else sings in this town, so other tests cannot be found.
	room := showThatSings(t, show.ModeLoop, now.Add(-time.Minute), namedSong{"Đường Về Qxq", "Lan Ánh"}, namedSong{"Hoa Qxq (Live)", "Ngọc Đức"})
	for words, expected := range map[string][]string{
		"duong ve qxq":     {"Đường Về Qxq"},
		"ĐƯỜNG  qxq":       {"Đường Về Qxq"},
		"qxq duo":          {"Đường Về Qxq"},
		"ngoc qxq":         {"Hoa Qxq (Live)"},
		"hoa-qxq live":     {"Hoa Qxq (Live)"},
		"qxq":              {"Đường Về Qxq", "Hoa Qxq (Live)"},
		"uong qxq":         {}, // the middle of a word
		"qxq nobody":       {},
		"%_qxq' OR 1=1 --": {},
		"q":                {},
		"%%":               {},
		"!?":               {},
	} {
		if found := titlesOf(songsFound(t, now, words)); !slices.Equal(found, expected) {
			t.Errorf("%q found %q", words, found)
		}
	}
	closeRoom(t, room.ShowID)
	if found := songsFound(t, now, "qxq"); len(found) != 0 {
		t.Errorf("a closed room still sings %+v", found)
	}
}

func TestWhatIsHeardSoonestComesFirst(t *testing.T) {
	now := moment()
	wanted, other := namedSong{"Trăng Wzw", "An"}, namedSong{"Wzw Sớm", "Bình"}
	late := showThatSings(t, show.ModeLoop, now, namedSong{"Filler", "An"}, wanted)
	sungNow := showThatSings(t, show.ModeLoop, now, wanted, namedSong{"Filler", "An"})
	evening := showThatSings(t, show.ModeOnce, now.Add(time.Hour), wanted, other)
	found := songsFound(t, now.Add(time.Second), "wzw")
	if !slices.Equal(titlesOf(found), []string{other.title, wanted.title}) {
		t.Fatalf("a title that begins with the words comes first: %+v", found)
	}
	places := []string{}
	for _, hearing := range found[1].Hearings {
		places = append(places, hearing.ShowID)
	}
	if !slices.Equal(places, []string{sungNow.ShowID, late.ShowID, evening.ShowID}) {
		t.Errorf("%+v", found[1].Hearings)
	}
}

func TestNobodyLearnsWhatAnEveningWithTicketsSings(t *testing.T) {
	now := moment()
	evening := showThatSings(t, show.ModeOnce, now.Add(time.Hour), namedSong{"Secret Vkv", "An"})
	if found := songsFound(t, now, "vkv"); len(found) != 1 {
		t.Fatalf("%+v", found)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO ticket_sales (show_id, price_points, capacity, is_open) VALUES ($1, 10, 10, true)`, evening.ShowID); err != nil {
		t.Fatal(err)
	}
	if found := songsFound(t, now, "vkv"); len(found) != 0 {
		t.Errorf("%+v", found)
	}
}
