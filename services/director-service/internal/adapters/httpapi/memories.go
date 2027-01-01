package httpapi

import (
	"net/http"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

type ticketStub struct {
	ShowID               string      `json:"showId"`
	ShowTitle            string      `json:"showTitle"`
	StartsAtMilliseconds int64       `json:"startsAtMilliseconds"`
	SceneryKey           string      `json:"sceneryKey"`
	AccentColor          string      `json:"accentColor"`
	TableNumber          int         `json:"tableNumber,omitempty"`
	ChairNumber          int         `json:"chairNumber,omitempty"`
	IsRemembered         bool        `json:"isRemembered"`
	Songs                []heardSong `json:"songs"`
}

type heardSong struct {
	Title  string `json:"title"`
	Artist string `json:"artist"`
}

func (api *API) listTicketStubs(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	stubs, err := api.useCases.TicketStubs.ListFor(request.Context(), visitor.ID)
	if err != nil {
		return err
	}
	bodies := make([]ticketStub, len(stubs))
	for index, stub := range stubs {
		songs := make([]heardSong, len(stub.Songs))
		for position, song := range stub.Songs {
			songs[position] = heardSong(song)
		}
		bodies[index] = ticketStub{stub.ShowID, stub.ShowTitle, stub.StartsAt.UnixMilli(), stub.SceneryKey, stub.AccentColor, stub.TableNumber, stub.ChairNumber, stub.IsRemembered, songs}
	}
	return writeJSON(response, http.StatusOK, struct {
		TicketStubs []ticketStub `json:"ticketStubs"`
	}{bodies})
}

type moment struct {
	AtMilliseconds int64               `json:"atMilliseconds"`
	Pulse          contracts.RoomPulse `json:"pulse"`
}

func (api *API) readMemory(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	memory, err := api.useCases.Memories.Relive(request.Context(), request.PathValue("showId"), visitor.ID)
	if err != nil {
		return err
	}
	return writeMemory(response, memory)
}

func writeMemory(response http.ResponseWriter, memory application.Memory) error {
	cues, moments := make([]contracts.StageCue, len(memory.Cues)), make([]moment, len(memory.Moments))
	for index, cue := range memory.Cues {
		cues[index] = contractmapping.Cue(cue)
	}
	for index, felt := range memory.Moments {
		moments[index] = moment{felt.At.UnixMilli(), contractmapping.Pulse(felt)}
	}
	return writeJSON(response, http.StatusOK, struct {
		Content contracts.StageContent `json:"content"`
		Cues    []contracts.StageCue   `json:"cues"`
		Moments []moment               `json:"moments"`
	}{contractmapping.Content(memory.Timeline), cues, moments})
}
