package draftdocument

import (
	"reflect"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// What the staff wrote has to come back when they change a room.
func TestNothingIsLostWhenADraftIsStored(t *testing.T) {
	look := scene.Look{Band: "jazz_trio", Costume: "midnight_gown", Weather: "smoke", Flower: "red_rose"}
	songs := []programme.DraftSong{{
		ArrangementKey: "cellar_swing", Title: "Swing", Artist: "The band", Duration: 3 * time.Minute, Tempo: show.TempoFaster,
		Singer: "man", Genre: show.GenreJazz, Mood: scene.MoodLively, StagingMode: show.StagingSingerSolo, CaptionAfter: "Next",
	}, {
		Provider: "vimeo", TrackID: "76979871", Title: "A film", Artist: "Its makers", Duration: time.Minute, Mood: scene.MoodWarm,
	}}
	room := programme.RoomDraft{
		Title: "Jazz", SceneryKeys: []string{"jazz_cellar"}, Look: look, Songs: songs, IsByHour: true,
		DayParts: []programme.DayPart{{StartsAt: 23 * time.Hour, Theme: "Late", Genres: []show.Genre{show.GenreJazz}, SceneryKey: "jazz_cellar"}},
	}
	if back := ToRoom(OfRoom(room)); !reflect.DeepEqual(back, room) {
		t.Errorf("\nstored %+v\nread   %+v", room, back)
	}
	evening := programme.Draft{
		Title: "Jazz", SceneryKeys: []string{"jazz_cellar"}, Look: look, OpeningCaption: "Welcome", ClosingCaption: "Good night", Songs: songs, Encore: &songs[0],
	}
	if back := ToDraft(Of(evening)); !reflect.DeepEqual(back, evening) {
		t.Errorf("\nstored %+v\nread   %+v", evening, back)
	}
}
