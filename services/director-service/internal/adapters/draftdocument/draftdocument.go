// Package draftdocument is how a draft is sent and stored.
package draftdocument

import (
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
	Title          string `json:"title,omitempty"`
	Artist         string `json:"artist,omitempty"`
	Singer         string `json:"singer,omitempty"`
	Mood           string `json:"mood"`
	StagingMode    string `json:"stagingMode,omitempty"`
	CaptionAfter   string `json:"captionAfter,omitempty"`
}

func Of(draft programme.Draft) Document {
	document := Document{
		Title: draft.Title, SceneryKeys: draft.SceneryKeys, OpeningCaption: draft.OpeningCaption, ClosingCaption: draft.ClosingCaption,
		Songs: make([]Song, len(draft.Songs)),
	}
	for index, song := range draft.Songs {
		document.Songs[index] = songOf(song)
	}
	if draft.Encore != nil {
		encore := songOf(*draft.Encore)
		document.Encore = &encore
	}
	return document
}

func songOf(song programme.DraftSong) Song {
	return Song{
		RecordingID: song.RecordingID, ArrangementKey: song.ArrangementKey, Title: song.Title, Artist: song.Artist,
		Singer: string(song.Singer), Mood: string(song.Mood), StagingMode: string(song.StagingMode), CaptionAfter: song.CaptionAfter,
	}
}

func ToDraft(document Document) programme.Draft {
	draft := programme.Draft{
		Title: document.Title, SceneryKeys: document.SceneryKeys, OpeningCaption: document.OpeningCaption, ClosingCaption: document.ClosingCaption,
		Songs: make([]programme.DraftSong, len(document.Songs)),
	}
	for index, song := range document.Songs {
		draft.Songs[index] = toSong(song)
	}
	if document.Encore != nil {
		encore := toSong(*document.Encore)
		draft.Encore = &encore
	}
	return draft
}

func toSong(song Song) programme.DraftSong {
	return programme.DraftSong{
		RecordingID: song.RecordingID, ArrangementKey: song.ArrangementKey, Title: song.Title, Artist: song.Artist,
		Singer: show.Singer(song.Singer), Mood: scene.Mood(song.Mood), StagingMode: show.StagingMode(song.StagingMode), CaptionAfter: song.CaptionAfter,
	}
}
