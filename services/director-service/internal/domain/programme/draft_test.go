package programme

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func ready(kind recording.Kind, key string) recording.Recording {
	return recording.Recording{ID: key, Title: "Title of " + key, Artist: "Artist", RightsNote: "My own voice", Status: recording.Ready,
		Published: recording.Published{Kind: kind, Duration: 3 * time.Minute, PlayableKey: key + ".file", VoiceTrackKey: key + ".json"}}
}

func draft() Draft {
	return Draft{Title: "An evening", SceneryKeys: []string{"velvet_room"}, OpeningCaption: "Welcome", ClosingCaption: "Good night", Songs: []DraftSong{
		{RecordingID: "film", Mood: scene.MoodDreamy, StagingMode: show.StagingBlendedVideo, CaptionAfter: "Next, a song"},
		{RecordingID: "song", Mood: scene.MoodWarm, Singer: show.SingerMan},
		{ArrangementKey: "rain_waltz", Title: "Waltz", Artist: "The house band", Mood: scene.MoodMelancholy},
		{RecordingID: "film", Mood: scene.MoodLively},
	}, Encore: &DraftSong{RecordingID: "secret", Mood: scene.MoodWarm}}
}

var archive = map[string]recording.Recording{
	"film": ready(recording.Video, "film"), "song": ready(recording.Audio, "song"), "secret": ready(recording.Audio, "secret"), "raw": {ID: "raw", Status: recording.Processing},
}

func TestADraftBecomesAWholeEvening(t *testing.T) {
	plan, err := draft().Plan(7, archive)
	if err != nil {
		t.Fatal(err)
	}
	evening, err := Compile(plan, counter())
	if err != nil {
		t.Fatal(err)
	}
	timeline := evening.Timeline
	kinds, captions := []show.SegmentKind{}, []string{}
	for _, segment := range timeline.Segments {
		kinds = append(kinds, segment.Kind)
		if segment.Caption != "" {
			captions = append(captions, segment.Caption)
		}
	}
	song, pause := show.SegmentSong, show.SegmentInterlude
	if want := []show.SegmentKind{show.SegmentBlackout, show.SegmentWalkOn, song, pause, song, pause, song, pause, song, show.SegmentFinale, show.SegmentFinale}; !slices.Equal(kinds, want) {
		t.Errorf("%v", kinds)
	}
	if !slices.Equal(captions, []string{"Welcome", "Next, a song", "Good night", "Good night"}) {
		t.Errorf("%q", captions)
	}
	film := timeline.Performances[timeline.Segments[2].PerformanceID]
	if film.Title != "Title of film" || film.Source.URL != "/media/film.file" || film.Source.VoiceTrackURL != "/media/film.json" || film.RightsNote == "" {
		t.Errorf("%+v", film)
	}
	if staging := timeline.Segments[2].StagingMode; staging != show.StagingBlendedVideo {
		t.Errorf("staged as %s", staging)
	}
	if evening.Encore == nil || evening.Encore.Performance.Title != "Title of secret" {
		t.Errorf("encore %+v", evening.Encore)
	}
	if !slices.Equal(plan.RecordingIDs, []string{"film", "song", "secret"}) {
		t.Errorf("uses %v", plan.RecordingIDs)
	}
}

func TestAVideoFromYouTubeIsShownOnTheScreen(t *testing.T) {
	video := DraftSong{VideoID: "aqz-KE-bpKQ", Title: "A film", Artist: "Its makers", Duration: 3 * time.Minute, Mood: scene.MoodWarm}
	planned := Draft{Title: "An evening", SceneryKeys: []string{"velvet_room"}, Songs: []DraftSong{video}}
	plan, err := planned.Plan(7, archive)
	if err != nil {
		t.Fatal(err)
	}
	evening, err := Compile(plan, counter())
	if err != nil {
		t.Fatal(err)
	}
	song := evening.Timeline.Segments[2]
	performance := evening.Timeline.Performances[song.PerformanceID]
	if song.StagingMode != show.StagingBigScreen || performance.Duration != 3*time.Minute || performance.Source != (show.Source{Kind: show.SourceYouTube, VideoID: "aqz-KE-bpKQ"}) {
		t.Errorf("%+v %+v", song, performance)
	}
}

func TestATrackFromElsewherePlaysInItsOwnPlayer(t *testing.T) {
	track := DraftSong{Provider: "soundcloud", TrackID: "293", Title: "Flickermood", Artist: "Forss", Duration: 213 * time.Second, Mood: scene.MoodWarm}
	room := RoomDraft{Title: "A room", SceneryKeys: []string{"velvet_room"}, Songs: []DraftSong{track}}
	plan, err := room.Plan(7, archive, Opening{})
	if err != nil {
		t.Fatal(err)
	}
	if source := plan.Performances[0].Source; source != (show.Source{Kind: show.SourceEmbedded, Provider: "soundcloud", TrackID: "293"}) {
		t.Errorf("%+v", source)
	}
	for name, spoil := range map[string]func(*DraftSong){
		"a place nobody can play from": func(song *DraftSong) { song.Provider = "spotify" },
		"no place":                     func(song *DraftSong) { song.Provider = "" },
		"no track":                     func(song *DraftSong) { song.TrackID = "" },
		"an address":                   func(song *DraftSong) { song.TrackID = "../admin" },
		"no length":                    func(song *DraftSong) { song.Duration = 0 },
		"also a video":                 func(song *DraftSong) { song.VideoID = "aqz-KE-bpKQ" },
	} {
		spoiled := track
		spoil(&spoiled)
		room.Songs = []DraftSong{spoiled}
		if _, err := room.Plan(7, archive, Opening{}); !errors.Is(err, ErrInvalidDraft) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestARoomTakesEveryVideoOnce(t *testing.T) {
	video := func(key string) DraftSong {
		return DraftSong{VideoID: key, Title: key, Artist: "a", Duration: time.Minute, Mood: scene.MoodWarm}
	}
	room := RoomDraft{Title: "A room", SceneryKeys: []string{"velvet_room"}, Songs: []DraftSong{video("aqz-KE-bpKQ"), video("eRsGyueVLvQ")}}
	if _, err := room.Plan(7, archive, Opening{}); err != nil {
		t.Fatal(err)
	}
	room.Songs = append(room.Songs, room.Songs[0])
	if _, err := room.Plan(7, archive, Opening{}); !errors.Is(err, ErrSongTwice) {
		t.Errorf("%v", err)
	}
}

func TestDraftsThatCannotBePerformed(t *testing.T) {
	for name, spoil := range map[string]func(*Draft){
		"no title":              func(draft *Draft) { draft.Title = " " },
		"no songs":              func(draft *Draft) { draft.Songs = nil },
		"too many songs":        func(draft *Draft) { draft.Songs = make([]DraftSong, maximumSongs+1) },
		"a speech":              func(draft *Draft) { draft.OpeningCaption = strings.Repeat("ạ", longestCaption+1) },
		"an unknown recording":  func(draft *Draft) { draft.Songs[0].RecordingID = "lost" },
		"one that is not ready": func(draft *Draft) { draft.Songs[0].RecordingID = "raw" },
		"neither of both":       func(draft *Draft) { draft.Songs[2].ArrangementKey = "" },
		"a lost encore":         func(draft *Draft) { draft.Encore = &DraftSong{RecordingID: "lost"} },
		"a video of no length":  func(draft *Draft) { draft.Songs[2] = DraftSong{VideoID: "aqz-KE-bpKQ", Title: "t", Artist: "a"} },
		"a video of nobody": func(draft *Draft) {
			draft.Songs[2] = DraftSong{VideoID: "aqz-KE-bpKQ", Title: "t", Duration: time.Minute}
		},
		"a video and a tune": func(draft *Draft) { draft.Songs[2].VideoID = "aqz-KE-bpKQ" },
		"both":               func(draft *Draft) { draft.Songs[2].RecordingID = "song" },
	} {
		spoiled := draft()
		spoil(&spoiled)
		if _, err := spoiled.Plan(7, archive); !errors.Is(err, ErrInvalidDraft) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestEveryTuneOfTheHouseHasATempo(t *testing.T) {
	for _, key := range show.ArrangementKeys() {
		if tune, _ := show.FindHouseTune(key); tune.BeatsPerMinute == 0 {
			t.Errorf("%s", key)
		}
	}
}

func TestTheBandPlaysAsLongAndAsFastAsItIsAsked(t *testing.T) {
	play := func(song DraftSong) (show.Performance, error) { return song.performance(nil) }
	usual, err := play(DraftSong{ArrangementKey: "late_ballad"})
	if err != nil || usual.Duration != houseSongLength || usual.BeatsPerMinute != 68 {
		t.Errorf("%+v, %v", usual, err)
	}
	asked, err := play(DraftSong{ArrangementKey: "late_ballad", Duration: 3 * time.Minute, Tempo: show.TempoSlower})
	if err != nil || asked.Duration != 3*time.Minute || asked.BeatsPerMinute != 58 {
		t.Errorf("%+v, %v", asked, err)
	}
	for _, refused := range []DraftSong{
		{ArrangementKey: "late_ballad", Duration: time.Second},
		{ArrangementKey: "late_ballad", Duration: time.Hour},
		{ArrangementKey: "late_ballad", Tempo: "presto"},
	} {
		if _, err := play(refused); err == nil {
			t.Errorf("%+v can be played", refused)
		}
	}
}
