package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

type listedSongBody struct {
	PerformanceID        string `json:"performanceId,omitempty"`
	Title                string `json:"title,omitempty"`
	Artist               string `json:"artist,omitempty"`
	GenreKey             string `json:"genreKey,omitempty"`
	StartsAtMilliseconds int64  `json:"startsAtMilliseconds"`
	EndsAtMilliseconds   int64  `json:"endsAtMilliseconds"`
	IsOpenToRequests     bool   `json:"isOpenToRequests,omitempty"`
}

func listedSongBodyOf(song show.ListedSong) listedSongBody {
	return listedSongBody{
		PerformanceID: song.PerformanceID, Title: song.Performance.Title, Artist: song.Performance.Artist, GenreKey: string(song.Performance.Genre),
		StartsAtMilliseconds: song.StartsAt.UnixMilli(), EndsAtMilliseconds: song.EndsAt.UnixMilli(), IsOpenToRequests: song.IsOpenToRequests,
	}
}

func (api *API) readSetList(response http.ResponseWriter, request *http.Request) error {
	listed, today, err := api.useCases.Shows.SetList(request.Context(), request.PathValue("showId"), knownRevision(request), api.identify(request))
	if err != nil {
		return err
	}
	songs := make([]listedSongBody, len(listed))
	for index, song := range listed {
		songs[index] = listedSongBodyOf(song)
	}
	return writeJSON(response, http.StatusOK, struct {
		Songs    []listedSongBody `json:"songs"`
		DayParts []dayPartBody    `json:"dayParts"`
	}{songs, dayPartBodies(today)})
}
