package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

func (api *API) blockGuest(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return api.setBlocked(response, request, visitor, true)
}

func (api *API) unblockGuest(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return api.setBlocked(response, request, visitor, false)
}

func (api *API) setBlocked(response http.ResponseWriter, request *http.Request, visitor guest.Guest, isBlocked bool) error {
	return answerNothing(response, api.useCases.Moderation.SetBlocked(request.Context(), visitor.ID, request.PathValue("guestId"), isBlocked))
}

func (api *API) reportMessage(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		ChatMessageID string `json:"chatMessageId"`
		Reason        string `json:"reason"`
	}](request)
	if err != nil {
		return err
	}
	return answerNothing(response, api.useCases.Moderation.Report(request.Context(), visitor.ID, body.ChatMessageID, body.Reason))
}
