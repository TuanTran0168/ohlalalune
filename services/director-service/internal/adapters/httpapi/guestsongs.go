package httpapi

import (
	"net/http"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

type roomSongBody struct {
	PerformanceID        string `json:"performanceId"`
	Title                string `json:"title"`
	Artist               string `json:"artist"`
	GenreKey             string `json:"genreKey,omitempty"`
	DurationMilliseconds int64  `json:"durationMilliseconds"`
}

type queuedSongBody struct {
	RequestID            string `json:"requestId"`
	Title                string `json:"title"`
	Artist               string `json:"artist"`
	StartsAtMilliseconds int64  `json:"startsAtMilliseconds"`
	EndsAtMilliseconds   int64  `json:"endsAtMilliseconds"`
	IsMine               bool   `json:"isMine"`
}

type guestSongSwitchesBody struct {
	TakesGuestSongs bool `json:"takesGuestSongs"`
	TakesLinks      bool `json:"takesLinks"`
}

func roomSongBodies(songs []application.RoomSong) []roomSongBody {
	bodies := make([]roomSongBody, len(songs))
	for index, song := range songs {
		performance := song.Performance
		bodies[index] = roomSongBody{song.PerformanceID, performance.Title, performance.Artist, string(performance.Genre), performance.Duration.Milliseconds()}
	}
	return bodies
}

func queuedSongBodyOf(song show.PlannedGuestSong, isMine bool) queuedSongBody {
	return queuedSongBody{
		RequestID: song.RequestID, Title: song.Performance.Title, Artist: song.Performance.Artist,
		StartsAtMilliseconds: song.StartsAt.UnixMilli(), EndsAtMilliseconds: song.EndsAt.UnixMilli(), IsMine: isMine,
	}
}

func (api *API) readGuestSongs(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	book, err := api.useCases.GuestSongs.Book(request.Context(), visitor, request.PathValue("showId"), knownRevision(request))
	if err != nil {
		return err
	}
	queue := make([]queuedSongBody, len(book.Queue))
	for index, song := range book.Queue {
		queue[index] = queuedSongBodyOf(song.PlannedGuestSong, song.IsMine)
	}
	return writeJSON(response, http.StatusOK, struct {
		guestSongSwitchesBody
		Songs          []roomSongBody   `json:"songs"`
		Queue          []queuedSongBody `json:"queue"`
		MaximumWaiting int              `json:"maximumWaiting"`
	}{guestSongSwitchesBody(book.GuestSongSwitches), roomSongBodies(book.Songs), queue, show.MaximumWaiting})
}

type linkBody struct {
	Link string `json:"link"`
}

type linkedTrackBody struct {
	Provider             string         `json:"provider"`
	IsPlayable           bool           `json:"isPlayable"`
	TrackID              string         `json:"trackId,omitempty"`
	Title                string         `json:"title"`
	Artist               string         `json:"artist,omitempty"`
	DurationMilliseconds int64          `json:"durationMilliseconds,omitempty"`
	Similar              []roomSongBody `json:"similar"`
}

func linkedTrackBodyOf(track application.LinkedTrack, similar []application.RoomSong) linkedTrackBody {
	trackID := track.Source.TrackID
	if track.Source.Kind == show.SourceYouTube {
		trackID = track.Source.VideoID
	}
	return linkedTrackBody{track.Provider, track.IsPlayable(), trackID, track.Title, track.Artist, track.Duration.Milliseconds(), roomSongBodies(similar)}
}

func (api *API) lookUpLink(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[linkBody](request)
	if err != nil {
		return err
	}
	found, err := api.useCases.GuestSongs.LookUp(request.Context(), visitor, request.PathValue("showId"), body.Link)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, linkedTrackBodyOf(found.LinkedTrack, found.Similar))
}

func (api *API) lookUpLinkForStaff(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[linkBody](request)
	if err != nil {
		return err
	}
	track, err := api.useCases.MusicLinks.LookUp(request.Context(), member, body.Link)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, linkedTrackBodyOf(track, nil))
}

func (api *API) askForSong(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		PerformanceID        string `json:"performanceId"`
		Link                 string `json:"link"`
		DurationMilliseconds int64  `json:"durationMilliseconds"`
	}](request)
	if err != nil {
		return err
	}
	if (body.PerformanceID == "") == (body.Link == "") || body.DurationMilliseconds < 0 || body.DurationMilliseconds > show.LongestGuestSong.Milliseconds() {
		return errInvalidBody
	}
	planned, err := api.useCases.GuestSongs.Ask(request.Context(), visitor, request.PathValue("showId"), application.AskedSong{
		PerformanceID: body.PerformanceID, Link: body.Link, Duration: time.Duration(body.DurationMilliseconds) * time.Millisecond,
	})
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusCreated, struct {
		RequestID            string `json:"requestId"`
		StartsAtMilliseconds int64  `json:"startsAtMilliseconds"`
		Revision             int64  `json:"revision"`
	}{planned.RequestID, planned.StartsAt.UnixMilli(), planned.Revision})
}

func (api *API) takeBackSong(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	if err := api.useCases.GuestSongs.TakeBack(request.Context(), visitor, request.PathValue("showId"), request.PathValue("requestId")); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}

func (api *API) removeGuestSong(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	if err := api.useCases.GuestSongs.Remove(request.Context(), member, request.PathValue("showId"), request.PathValue("requestId")); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}

func (api *API) switchGuestSongs(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[guestSongSwitchesBody](request)
	if err != nil {
		return err
	}
	if err := api.useCases.GuestSongs.Switch(request.Context(), member, request.PathValue("showId"), application.GuestSongSwitches(body)); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}
