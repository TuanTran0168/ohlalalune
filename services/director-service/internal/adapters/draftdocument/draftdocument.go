// Package draftdocument is how a draft is sent and stored.
package draftdocument

import (
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// Document is ProgrammeDraft of openapi.yaml. It is stored as it was sent.
type Document struct {
	Title          string   `json:"title"`
	SceneryKeys    []string `json:"sceneryKeys"`
	Look           *Look    `json:"look,omitempty"`
	OpeningCaption string   `json:"openingCaption,omitempty"`
	ClosingCaption string   `json:"closingCaption,omitempty"`
	Songs          []Song   `json:"songs"`
	Encore         *Song    `json:"encore,omitempty"`
}

// Look is StageLook of openapi.yaml.
type Look struct {
	BandKey     string `json:"bandKey,omitempty"`
	CostumeKey  string `json:"costumeKey,omitempty"`
	WeatherKind string `json:"weatherKind,omitempty"`
	FlowerKey   string `json:"flowerKey,omitempty"`
}

func lookOf(look scene.Look) *Look {
	if look == (scene.Look{}) {
		return nil
	}
	return &Look{BandKey: look.Band, CostumeKey: look.Costume, WeatherKind: look.Weather, FlowerKey: look.Flower}
}

func toLook(document *Look) scene.Look {
	if document == nil {
		return scene.Look{}
	}
	return scene.Look{Band: document.BandKey, Costume: document.CostumeKey, Weather: document.WeatherKind, Flower: document.FlowerKey}
}

type Song struct {
	RecordingID    string `json:"recordingId,omitempty"`
	ArrangementKey string `json:"arrangementKey,omitempty"`
	VideoID        string `json:"videoId,omitempty"`
	Provider       string `json:"provider,omitempty"`
	TrackID        string `json:"trackId,omitempty"`
	// DurationMilliseconds belongs to a video, a track or a tune of the house band.
	DurationMilliseconds int64  `json:"durationMilliseconds,omitempty"`
	Tempo                string `json:"tempo,omitempty"`
	Title                string `json:"title,omitempty"`
	Artist               string `json:"artist,omitempty"`
	Singer               string `json:"singer,omitempty"`
	GenreKey             string `json:"genreKey,omitempty"`
	Mood                 string `json:"mood"`
	StagingMode          string `json:"stagingMode,omitempty"`
	CaptionAfter         string `json:"captionAfter,omitempty"`
}

// Room is RoomDraft of openapi.yaml.
type Room struct {
	Title       string    `json:"title"`
	SceneryKeys []string  `json:"sceneryKeys"`
	Look        *Look     `json:"look,omitempty"`
	Songs       []Song    `json:"songs"`
	IsByHour    bool      `json:"isByHour,omitempty"`
	DayParts    []DayPart `json:"dayParts,omitempty"`
}

type DayPart struct {
	StartsAtMinute int      `json:"startsAtMinute"`
	Theme          string   `json:"theme"`
	GenreKeys      []string `json:"genreKeys"`
	SceneryKey     string   `json:"sceneryKey"`
}

func OfRoom(draft programme.RoomDraft) Room {
	room := Room{Title: draft.Title, SceneryKeys: draft.SceneryKeys, Look: lookOf(draft.Look), Songs: songsOf(draft.Songs), IsByHour: draft.IsByHour}
	for _, part := range draft.DayParts {
		document := DayPart{StartsAtMinute: int(part.StartsAt / time.Minute), Theme: part.Theme, SceneryKey: part.SceneryKey}
		for _, genre := range part.Genres {
			document.GenreKeys = append(document.GenreKeys, string(genre))
		}
		room.DayParts = append(room.DayParts, document)
	}
	return room
}

func ToRoom(document Room) programme.RoomDraft {
	draft := programme.RoomDraft{Title: document.Title, SceneryKeys: document.SceneryKeys, Look: toLook(document.Look), Songs: toSongs(document.Songs), IsByHour: document.IsByHour}
	for _, part := range document.DayParts {
		planned := programme.DayPart{StartsAt: time.Duration(part.StartsAtMinute) * time.Minute, Theme: part.Theme, SceneryKey: part.SceneryKey}
		for _, key := range part.GenreKeys {
			planned.Genres = append(planned.Genres, show.Genre(key))
		}
		draft.DayParts = append(draft.DayParts, planned)
	}
	return draft
}

func Of(draft programme.Draft) Document {
	document := Document{
		Title: draft.Title, SceneryKeys: draft.SceneryKeys, Look: lookOf(draft.Look), OpeningCaption: draft.OpeningCaption, ClosingCaption: draft.ClosingCaption,
		Songs: songsOf(draft.Songs),
	}
	if draft.Encore != nil {
		encore := songOf(*draft.Encore)
		document.Encore = &encore
	}
	return document
}

func songsOf(drafts []programme.DraftSong) []Song {
	songs := make([]Song, len(drafts))
	for index, song := range drafts {
		songs[index] = songOf(song)
	}
	return songs
}

func songOf(song programme.DraftSong) Song {
	return Song{
		RecordingID: song.RecordingID, ArrangementKey: song.ArrangementKey, Title: song.Title, Artist: song.Artist,
		VideoID: song.VideoID, Provider: song.Provider, TrackID: song.TrackID, DurationMilliseconds: song.Duration.Milliseconds(), Tempo: string(song.Tempo),
		Singer: string(song.Singer), GenreKey: string(song.Genre), Mood: string(song.Mood), StagingMode: string(song.StagingMode), CaptionAfter: song.CaptionAfter,
	}
}

func ToDraft(document Document) programme.Draft {
	draft := programme.Draft{
		Title: document.Title, SceneryKeys: document.SceneryKeys, Look: toLook(document.Look), OpeningCaption: document.OpeningCaption, ClosingCaption: document.ClosingCaption,
		Songs: toSongs(document.Songs),
	}
	if document.Encore != nil {
		encore := toSong(*document.Encore)
		draft.Encore = &encore
	}
	return draft
}

func toSongs(songs []Song) []programme.DraftSong {
	drafts := make([]programme.DraftSong, len(songs))
	for index, song := range songs {
		drafts[index] = toSong(song)
	}
	return drafts
}

func toSong(song Song) programme.DraftSong {
	return programme.DraftSong{
		RecordingID: song.RecordingID, ArrangementKey: song.ArrangementKey, Title: song.Title, Artist: song.Artist,
		VideoID: song.VideoID, Provider: song.Provider, TrackID: song.TrackID, Duration: time.Duration(song.DurationMilliseconds) * time.Millisecond, Tempo: show.Tempo(song.Tempo),
		Singer: show.Singer(song.Singer), Genre: show.Genre(song.GenreKey), Mood: scene.Mood(song.Mood), StagingMode: show.StagingMode(song.StagingMode), CaptionAfter: song.CaptionAfter,
	}
}
