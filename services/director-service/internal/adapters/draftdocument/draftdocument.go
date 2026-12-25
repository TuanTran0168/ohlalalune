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
	OpeningCaption string   `json:"openingCaption,omitempty"`
	ClosingCaption string   `json:"closingCaption,omitempty"`
	Songs          []Song   `json:"songs"`
	Encore         *Song    `json:"encore,omitempty"`
}

type Song struct {
	RecordingID    string `json:"recordingId,omitempty"`
	ArrangementKey string `json:"arrangementKey,omitempty"`
	VideoID        string `json:"videoId,omitempty"`
	// DurationMilliseconds belongs to a video.
	DurationMilliseconds int64  `json:"durationMilliseconds,omitempty"`
	Title                string `json:"title,omitempty"`
	Artist               string `json:"artist,omitempty"`
	Singer               string `json:"singer,omitempty"`
	Mood                 string `json:"mood"`
	StagingMode          string `json:"stagingMode,omitempty"`
	CaptionAfter         string `json:"captionAfter,omitempty"`
}

// Room is RoomDraft of openapi.yaml.
type Room struct {
	Title       string   `json:"title"`
	SceneryKeys []string `json:"sceneryKeys"`
	Songs       []Song   `json:"songs"`
}

func OfRoom(draft programme.RoomDraft) Room {
	return Room{Title: draft.Title, SceneryKeys: draft.SceneryKeys, Songs: songsOf(draft.Songs)}
}

func ToRoom(document Room) programme.RoomDraft {
	return programme.RoomDraft{Title: document.Title, SceneryKeys: document.SceneryKeys, Songs: toSongs(document.Songs)}
}

func Of(draft programme.Draft) Document {
	document := Document{
		Title: draft.Title, SceneryKeys: draft.SceneryKeys, OpeningCaption: draft.OpeningCaption, ClosingCaption: draft.ClosingCaption,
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
		VideoID: song.VideoID, DurationMilliseconds: song.Duration.Milliseconds(),
		Singer: string(song.Singer), Mood: string(song.Mood), StagingMode: string(song.StagingMode), CaptionAfter: song.CaptionAfter,
	}
}

func ToDraft(document Document) programme.Draft {
	draft := programme.Draft{
		Title: document.Title, SceneryKeys: document.SceneryKeys, OpeningCaption: document.OpeningCaption, ClosingCaption: document.ClosingCaption,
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
		VideoID: song.VideoID, Duration: time.Duration(song.DurationMilliseconds) * time.Millisecond,
		Singer: show.Singer(song.Singer), Mood: scene.Mood(song.Mood), StagingMode: show.StagingMode(song.StagingMode), CaptionAfter: song.CaptionAfter,
	}
}
