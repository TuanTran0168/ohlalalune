package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

type requestableSong struct {
	PerformanceID string `json:"performanceId"`
	Title         string `json:"title"`
	Artist        string `json:"artist"`
	RequestCount  int    `json:"requestCount"`
}

func (api *API) readRequestBook(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	book, err := api.useCases.Requests.Book(request.Context(), visitor, request.PathValue("showId"))
	if err != nil {
		return err
	}
	body := struct {
		ClosesAtMilliseconds int64             `json:"closesAtMilliseconds,omitempty"`
		OwnPerformanceID     string            `json:"ownPerformanceId,omitempty"`
		OwnDedicationKey     string            `json:"ownDedicationKey,omitempty"`
		Songs                []requestableSong `json:"songs"`
	}{Songs: []requestableSong{}}
	if !book.ClosesAt.IsZero() {
		body.ClosesAtMilliseconds = book.ClosesAt.UnixMilli()
	}
	if book.Own != nil {
		body.OwnPerformanceID, body.OwnDedicationKey = book.Own.PerformanceID, book.Own.DedicationKey
	}
	for _, song := range book.Songs {
		body.Songs = append(body.Songs, requestableSong{song.PerformanceID, song.Performance.Title, song.Performance.Artist, book.Counts[song.PerformanceID]})
	}
	return writeJSON(response, http.StatusOK, body)
}

func (api *API) requestSong(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		PerformanceID string `json:"performanceId"`
		DedicationKey string `json:"dedicationKey"`
	}](request)
	if err != nil {
		return err
	}
	return answerNothing(response, api.useCases.Requests.Put(request.Context(), application.SongRequest{
		ShowID: request.PathValue("showId"), GuestID: visitor.ID, PerformanceID: body.PerformanceID, DedicationKey: body.DedicationKey,
	}))
}
