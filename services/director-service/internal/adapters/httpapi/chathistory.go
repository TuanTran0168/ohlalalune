package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

type keptMessageBody struct {
	ChatMessageID      string `json:"chatMessageId"`
	GuestID            string `json:"guestId,omitempty"`
	DisplayName        string `json:"displayName,omitempty"`
	Text               string `json:"text"`
	SentAtMilliseconds int64  `json:"sentAtMilliseconds"`
}

func (api *API) readChatHistory(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	query := request.URL.Query()
	messages, hasEarlier, err := api.useCases.ChatHistory.Read(request.Context(), visitor, request.PathValue("showId"), query.Get("scope"), query.Get("before"))
	if err != nil {
		return err
	}
	bodies := make([]keptMessageBody, len(messages))
	for index, message := range messages {
		bodies[index] = keptMessageBody{message.ID, message.AuthorID, message.AuthorName, message.Text, message.At.UnixMilli()}
	}
	return writeJSON(response, http.StatusOK, struct {
		Messages   []keptMessageBody `json:"messages"`
		HasEarlier bool              `json:"hasEarlier"`
	}{bodies, hasEarlier})
}
