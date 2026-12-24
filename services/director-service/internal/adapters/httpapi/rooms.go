package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/draftdocument"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

type roomBody struct {
	ShowID            string             `json:"showId"`
	Revision          int64              `json:"revision"`
	RoundMilliseconds int64              `json:"roundMilliseconds"`
	CurrentSongTitle  string             `json:"currentSongTitle,omitempty"`
	Room              draftdocument.Room `json:"room"`
}

func (api *API) listRooms(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	open, err := api.useCases.Rooms.List(request.Context())
	if err != nil {
		return err
	}
	now := api.useCases.Clock.Now()
	rooms := make([]roomBody, len(open))
	for index, room := range open {
		timeline := room.Timeline
		rooms[index] = roomBody{room.ShowID, timeline.Revision, timeline.TotalDuration().Milliseconds(), currentSongTitle(timeline, now), draftdocument.OfRoom(room.Draft)}
	}
	return writeJSON(response, http.StatusOK, struct {
		Rooms []roomBody `json:"rooms"`
	}{rooms})
}

func (api *API) openRoom(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	document, err := readJSON[draftdocument.Room](request)
	if err != nil {
		return err
	}
	timeline, err := api.useCases.Rooms.Open(request.Context(), member, draftdocument.ToRoom(document))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusCreated, struct {
		ShowID string `json:"showId"`
	}{timeline.ShowID})
}

func (api *API) changeRoom(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[struct {
		Revision int64              `json:"revision"`
		Room     draftdocument.Room `json:"room"`
	}](request)
	if err != nil {
		return err
	}
	if _, err := api.useCases.Rooms.Change(request.Context(), member, request.PathValue("showId"), body.Revision, draftdocument.ToRoom(body.Room)); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}
