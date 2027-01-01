package httpapi

import (
	"net/http"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
)

type tableBody struct {
	ShowID      string           `json:"showId"`
	TableID     string           `json:"tableId"`
	TableNumber int              `json:"tableNumber"`
	Position    string           `json:"position"`
	InviteCode  string           `json:"inviteCode"`
	Seats       []contracts.Seat `json:"seats"`
}

func tableBodyOf(table seating.Table) tableBody {
	return tableBody{table.ShowID, table.ID, table.Number, string(table.Position), table.InviteCode, contractmapping.Seats(table.Seats)}
}

func (api *API) openTable(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		Position string `json:"position"`
	}](request)
	if err != nil {
		return err
	}
	table, err := api.useCases.Tables.Open(request.Context(), visitor, request.PathValue("showId"), body.Position)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusCreated, tableBodyOf(table))
}

func (api *API) readInvitation(response http.ResponseWriter, request *http.Request) error {
	table, err := api.useCases.Tables.FindByInvitation(request.Context(), api.networkAddress(request), request.PathValue("inviteCode"))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, tableBodyOf(table))
}

func (api *API) takeSeat(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		InviteCode  string `json:"inviteCode"`
		ChairNumber int    `json:"chairNumber"`
	}](request)
	if err != nil {
		return err
	}
	table, err := api.useCases.Tables.TakeSeat(request.Context(), visitor, request.PathValue("tableId"), body.InviteCode, body.ChairNumber)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, tableBodyOf(table))
}

func (api *API) leaveSeat(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return answerNothing(response, api.useCases.Tables.LeaveSeat(request.Context(), visitor, request.PathValue("tableId")))
}

func (api *API) openVoice(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	if api.useCases.Voice == nil {
		return application.ErrVoiceUnavailable
	}
	access, err := api.useCases.Voice.IssueAccess(request.Context(), visitor, request.PathValue("tableId"))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, struct {
		URL                   string `json:"url"`
		Token                 string `json:"token"`
		ExpiresAtMilliseconds int64  `json:"expiresAtMilliseconds"`
	}{access.URL, access.Token, access.ExpiresAt.UnixMilli()})
}
