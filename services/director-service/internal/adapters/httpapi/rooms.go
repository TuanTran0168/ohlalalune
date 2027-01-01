package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/draftdocument"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

type roomBody struct {
	ShowID            string `json:"showId"`
	Title             string `json:"title"`
	SceneryKey        string `json:"sceneryKey"`
	SongCount         int    `json:"songCount"`
	Revision          int64  `json:"revision"`
	RoundMilliseconds int64  `json:"roundMilliseconds"`
	CurrentSongTitle  string `json:"currentSongTitle,omitempty"`
	CurrentTheme      string `json:"currentTheme,omitempty"`
	CompanySeats      int    `json:"companySeats"`
	guestSongSwitchesBody
	// Queue are the songs that guests asked for, on stage or still to come.
	Queue []queuedSongBody `json:"queue"`
	// Room is missing when the room was opened from a file.
	Room *draftdocument.Room `json:"room,omitempty"`
}

func (api *API) listRooms(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	open, err := api.useCases.Rooms.List(request.Context())
	if err != nil {
		return err
	}
	now := api.useCases.Clock.Now()
	rooms := make([]roomBody, len(open))
	for index, room := range open {
		timeline, revision := room.Timeline, room.Revision
		if room.IsFromFile {
			revision = timeline.Revision
		}
		cue := timeline.Resolve(now)
		rooms[index] = roomBody{
			ShowID: room.ShowID, Title: timeline.Title, SceneryKey: cue.SceneryKey, CurrentTheme: cue.Theme,
			SongCount: len(songTitles(timeline)),
			Revision:  revision, RoundMilliseconds: timeline.TotalDuration().Milliseconds(),
			CurrentSongTitle: currentSongTitle(timeline, now), CompanySeats: room.CompanySeats,
			guestSongSwitchesBody: guestSongSwitchesBody(room.Switches), Queue: []queuedSongBody{},
		}
		for _, song := range timeline.GuestSongsAhead(now) {
			rooms[index].Queue = append(rooms[index].Queue, queuedSongBodyOf(song, false))
		}
		if !room.IsFromFile {
			document := draftdocument.OfRoom(room.Draft)
			rooms[index].Room = &document
		}
	}
	return writeJSON(response, http.StatusOK, struct {
		Rooms         []roomBody `json:"rooms"`
		OffersCompany bool       `json:"offersCompany"`
	}{rooms, api.useCases.Rooms.OffersCompany})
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

func (api *API) inviteCompany(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[struct {
		Seats int `json:"seats"`
	}](request)
	if err != nil {
		return err
	}
	if err := api.useCases.Rooms.InviteCompany(request.Context(), member, request.PathValue("showId"), body.Seats); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}
