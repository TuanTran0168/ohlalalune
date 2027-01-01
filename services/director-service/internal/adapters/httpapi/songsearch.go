package httpapi

import "net/http"

type foundSongBody struct {
	Title    string        `json:"title"`
	Artist   string        `json:"artist"`
	Hearings []hearingBody `json:"hearings"`
}

func (api *API) searchSongs(response http.ResponseWriter, request *http.Request) error {
	found, err := api.useCases.SongSearch.Find(request.Context(), request.URL.Query().Get("words"))
	if err != nil {
		return err
	}
	bodies := make([]foundSongBody, len(found))
	for index, song := range found {
		bodies[index] = foundSongBody{Title: song.Title, Artist: song.Artist, Hearings: make([]hearingBody, len(song.Hearings))}
		for place, hearing := range song.Hearings {
			bodies[index].Hearings[place] = hearingBodyOf(hearing)
		}
	}
	return writeJSON(response, http.StatusOK, songsBody[foundSongBody]{bodies})
}
