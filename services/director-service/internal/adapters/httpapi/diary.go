package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

type heardSongBody struct {
	HeardSongID         string       `json:"heardSongId"`
	Title               string       `json:"title"`
	Artist              string       `json:"artist"`
	ShowTitle           string       `json:"showTitle"`
	HeardAtMilliseconds int64        `json:"heardAtMilliseconds"`
	Times               int          `json:"times"`
	FavouriteSongID     string       `json:"favouriteSongId,omitempty"`
	Hearing             *hearingBody `json:"hearing,omitempty"`
}

type diaryBody struct {
	IsOffered bool            `json:"isOffered"`
	IsKept    bool            `json:"isKept"`
	Songs     []heardSongBody `json:"songs"`
}

func (api *API) diaryBodyOf(diary application.Diary) diaryBody {
	body := diaryBody{api.useCases.Diary.IsOffered, diary.IsKept, make([]heardSongBody, len(diary.Songs))}
	for index, song := range diary.Songs {
		body.Songs[index] = heardSongBody{
			HeardSongID: song.ID, Title: song.Title, Artist: song.Artist, ShowTitle: song.ShowTitle,
			HeardAtMilliseconds: song.HeardAt.UnixMilli(), Times: song.Times,
			FavouriteSongID: song.FavouriteID, Hearing: optionalHearingBodyOf(song.Next),
		}
	}
	return body
}

// Whoever comes for the first time will have a diary until they say no.
func emptyDiary(api *API) any { return api.diaryBodyOf(application.Diary{IsKept: true}) }

func (api *API) readDiary(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	diary, err := api.useCases.Diary.Read(request.Context(), visitor)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, api.diaryBodyOf(diary))
}

func (api *API) switchDiary(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		IsKept *bool `json:"isKept"`
	}](request)
	if err != nil {
		return err
	}
	if body.IsKept == nil {
		return errInvalidBody
	}
	return answerNothing(response, api.useCases.Diary.Keep(request.Context(), visitor, *body.IsKept))
}

func (api *API) clearDiary(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return answerNothing(response, api.useCases.Diary.Clear(request.Context(), visitor))
}

func (api *API) removeHeardSong(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return answerNothing(response, api.useCases.Diary.Remove(request.Context(), visitor, request.PathValue("heardSongId")))
}

func (api *API) likeHeardSong(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	favouriteID, err := api.useCases.Diary.Like(request.Context(), visitor, request.PathValue("heardSongId"))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, keptFavouriteBody{favouriteID})
}
