package httpapi

import (
	"net/http"
	"time"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/google/uuid"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

type showSummary struct {
	ShowID                  string        `json:"showId"`
	Title                   string        `json:"title"`
	Mode                    string        `json:"mode"`
	SceneryKey              string        `json:"sceneryKey"`
	AccentColor             string        `json:"accentColor"`
	DoorsOpenAtMilliseconds int64         `json:"doorsOpenAtMilliseconds"`
	StartsAtMilliseconds    int64         `json:"startsAtMilliseconds"`
	DurationMilliseconds    int64         `json:"durationMilliseconds"`
	SongTitles              []string      `json:"songTitles"`
	GenreKeys               []show.Genre  `json:"genreKeys"`
	CurrentSongTitle        string        `json:"currentSongTitle,omitempty"`  // of an always-open room
	DayParts                []dayPartBody `json:"dayParts,omitempty"`          // of a room whose music follows the hour
	TicketPricePoints       int64         `json:"ticketPricePoints,omitempty"` // missing when the show is free
	TicketsRemaining        *int          `json:"ticketsRemaining,omitempty"`
}

type dayPartBody struct {
	Theme                string `json:"theme"`
	SceneryKey           string `json:"sceneryKey"`
	StartsAtMilliseconds int64  `json:"startsAtMilliseconds"`
}

func dayPartBodies(parts []show.PartOfToday) []dayPartBody {
	bodies := make([]dayPartBody, len(parts))
	for index, part := range parts {
		bodies[index] = dayPartBody{part.Theme, part.SceneryKey, part.StartsAt.UnixMilli()}
	}
	return bodies
}

func summarise(listed application.ListedShow, now time.Time) showSummary {
	timeline := listed.Timeline
	sceneryKey := timeline.Resolve(now).SceneryKey
	summary := showSummary{
		ShowID: timeline.ShowID, Title: timeline.Title, Mode: string(timeline.Mode),
		SceneryKey: sceneryKey, AccentColor: timeline.Scenes[sceneryKey].AccentColor,
		DoorsOpenAtMilliseconds: timeline.DoorsOpenAt.UnixMilli(), StartsAtMilliseconds: timeline.StartsAt.UnixMilli(),
		DurationMilliseconds: timeline.TotalDuration().Milliseconds(), SongTitles: songTitles(timeline),
		GenreKeys: timeline.Genres(now),
	}
	if timeline.Mode == show.ModeLoop {
		summary.CurrentSongTitle = currentSongTitle(timeline, now)
		summary.DayParts = dayPartBodies(timeline.Today(now))
	}
	if sale := listed.Sale; sale != nil {
		remaining := 0
		if sale.IsOpen {
			remaining = sale.Remaining()
		}
		summary.TicketPricePoints, summary.TicketsRemaining = sale.Points, &remaining
	}
	return summary
}

// currentSongTitle is the next song during a pause, and empty when nothing follows.
func currentSongTitle(timeline show.Timeline, now time.Time) string {
	cue := timeline.Resolve(now)
	if cue.Current.PerformanceID != "" {
		return timeline.Performances[cue.Current.PerformanceID].Title
	}
	if cue.Next != nil {
		return timeline.Performances[cue.Next.PerformanceID].Title
	}
	return ""
}

// songTitles names every song once, although a round of a music room has it
// several times.
func songTitles(timeline show.Timeline) []string {
	titles, known := []string{}, map[string]bool{}
	for _, segment := range timeline.Segments {
		if segment.Kind == show.SegmentSong && !segment.IsRequestSlot && !known[segment.PerformanceID] {
			known[segment.PerformanceID] = true
			titles = append(titles, timeline.Performances[segment.PerformanceID].Title)
		}
	}
	return titles
}

func (api *API) listShows(response http.ResponseWriter, request *http.Request) error {
	page := request.URL.Query().Get("after")
	if _, err := uuid.Parse(page); page != "" && err != nil {
		return application.ErrShowNotFound
	}
	listed, nextPage, err := api.useCases.Shows.List(request.Context(), page)
	if err != nil {
		return err
	}
	now := api.useCases.Clock.Now()
	return writeJSON(response, http.StatusOK, struct {
		ServerTimeMilliseconds int64         `json:"serverTimeMilliseconds"`
		NextPage               string        `json:"nextPage,omitempty"`
		Shows                  []showSummary `json:"shows"`
	}{now.UnixMilli(), nextPage, summariseAll(listed, now)})
}

type ticketsBody struct {
	Shows []showSummary `json:"shows"`
}

func noTickets(*API) any { return ticketsBody{[]showSummary{}} }

func (api *API) listTickets(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	listed, err := api.useCases.Shows.ListTickets(request.Context(), visitor)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, ticketsBody{summariseAll(listed, api.useCases.Clock.Now())})
}

func summariseAll(listed []application.ListedShow, now time.Time) []showSummary {
	summaries := make([]showSummary, len(listed))
	for index, item := range listed {
		summaries[index] = summarise(item, now)
	}
	return summaries
}

func (api *API) readShow(response http.ResponseWriter, request *http.Request) error {
	listed, err := api.useCases.Shows.Announce(request.Context(), request.PathValue("showId"))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, summarise(listed, api.useCases.Clock.Now()))
}

func (api *API) readStage(response http.ResponseWriter, request *http.Request) error {
	timeline, cue, err := api.useCases.Shows.Stage(request.Context(), request.PathValue("showId"), api.identify(request))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, struct {
		ServerTimeMilliseconds int64                  `json:"serverTimeMilliseconds"`
		Cue                    contracts.StageCue     `json:"cue"`
		Content                contracts.StageContent `json:"content"`
	}{api.useCases.Clock.Now().UnixMilli(), contractmapping.Cue(cue), contractmapping.Content(timeline)})
}

func (api *API) downloadCalendar(response http.ResponseWriter, request *http.Request) error {
	timeline, err := api.useCases.Shows.Find(request.Context(), request.PathValue("showId"))
	if err != nil {
		return err
	}
	response.Header().Set("Content-Type", "text/calendar; charset=utf-8")
	response.Header().Set("Content-Disposition", `attachment; filename="ohlalalune.ics"`)
	_, _ = response.Write([]byte(calendar(timeline, api.useCases.Clock.Now())))
	return nil
}

func (api *API) admitGuest(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	admission, token, err := api.useCases.Admissions.Execute(request.Context(), visitor, request.PathValue("showId"))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, struct {
		AdmissionToken        string `json:"admissionToken"`
		ExpiresAtMilliseconds int64  `json:"expiresAtMilliseconds"`
		CanChat               bool   `json:"canChat"`
		HasVoice              bool   `json:"hasVoice"`
	}{token, admission.ExpiresAt.UnixMilli(), admission.CanChat, api.useCases.Voice != nil})
}
