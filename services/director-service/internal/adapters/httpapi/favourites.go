package httpapi

import (
	"net/http"
	"strconv"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

type hearingBody struct {
	ShowID         string `json:"showId"`
	ShowTitle      string `json:"showTitle"`
	Mode           string `json:"mode"`
	AtMilliseconds int64  `json:"atMilliseconds"`
}

func hearingBodyOf(hearing application.Hearing) hearingBody {
	return hearingBody{hearing.ShowID, hearing.ShowTitle, string(hearing.Mode), hearing.At.UnixMilli()}
}

func optionalHearingBodyOf(hearing *application.Hearing) *hearingBody {
	if hearing == nil {
		return nil
	}
	body := hearingBodyOf(*hearing)
	return &body
}

type favouriteBody struct {
	FavouriteSongID string       `json:"favouriteSongId"`
	Title           string       `json:"title"`
	Artist          string       `json:"artist"`
	Hearing         *hearingBody `json:"hearing,omitempty"`
}

type likedBody struct {
	PerformanceID   string `json:"performanceId"`
	FavouriteSongID string `json:"favouriteSongId"`
}

type keptFavouriteBody struct {
	FavouriteSongID string `json:"favouriteSongId"`
}

type songsBody[Song any] struct {
	Songs []Song `json:"songs"`
}

func noFavourites(*API) any { return songsBody[favouriteBody]{[]favouriteBody{}} }

func (api *API) listFavourites(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	listed, err := api.useCases.Favourites.List(request.Context(), visitor)
	if err != nil {
		return err
	}
	bodies := make([]favouriteBody, len(listed))
	for index, song := range listed {
		bodies[index] = favouriteBody{song.ID, song.Title, song.Artist, optionalHearingBodyOf(song.Next)}
	}
	return writeJSON(response, http.StatusOK, songsBody[favouriteBody]{bodies})
}

// knownRevision is 0 for a browser that knows none: it takes any.
func knownRevision(request *http.Request) int64 {
	revision, _ := strconv.ParseInt(request.URL.Query().Get("revision"), 10, 64)
	return revision
}

func (api *API) listFavouritesOfShow(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	liked, err := api.useCases.Favourites.InShow(request.Context(), visitor, request.PathValue("showId"), knownRevision(request))
	if err != nil {
		return err
	}
	bodies := []likedBody{}
	for performanceID, favouriteID := range liked {
		bodies = append(bodies, likedBody{performanceID, favouriteID})
	}
	return writeJSON(response, http.StatusOK, songsBody[likedBody]{bodies})
}

func (api *API) likeSong(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	favouriteID, err := api.useCases.Favourites.Like(request.Context(), visitor, request.PathValue("showId"), request.PathValue("performanceId"))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, keptFavouriteBody{favouriteID})
}

func (api *API) dropFavourite(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return answerNothing(response, api.useCases.Favourites.Drop(request.Context(), visitor, request.PathValue("favouriteSongId")))
}
