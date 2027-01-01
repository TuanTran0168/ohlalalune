package httpapi

import (
	"context"
	"net"
	"net/http"
	"slices"
	"time"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/google/uuid"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	cookieName = "ohlalalune_guest"
	// secureCookieName uses a prefix with which browsers refuse the cookie when
	// it was not set over HTTPS by this exact host.
	secureCookieName = "__Host-ohlalalune_guest"
	cookieLifetime   = 365 * 24 * time.Hour
)

func (api *API) cookieName() string {
	if api.settings.IsSecure {
		return secureCookieName
	}
	return cookieName
}

func (api *API) sessionSecret(request *http.Request) string {
	cookie, err := request.Cookie(api.cookieName())
	if err != nil {
		return ""
	}
	return cookie.Value
}

// setGuestCookie also starts the lifetime of a cookie anew.
func (api *API) setGuestCookie(response http.ResponseWriter, secret string) {
	http.SetCookie(response, &http.Cookie{
		Name: api.cookieName(), Value: secret, Path: "/", MaxAge: int(cookieLifetime.Seconds()),
		HttpOnly: true, Secure: api.settings.IsSecure, SameSite: http.SameSiteLaxMode,
	})
}

func (api *API) networkAddress(request *http.Request) string {
	if address := request.Header.Get("X-Real-IP"); api.settings.TrustsProxyHeaders && address != "" {
		return address
	}
	host, _, err := net.SplitHostPort(request.RemoteAddr)
	if err != nil {
		return request.RemoteAddr
	}
	return host
}

func (api *API) openGuestSession(response http.ResponseWriter, request *http.Request) error {
	body, err := readJSON[struct {
		DisplayName    string `json:"displayName"`
		InvitationCode string `json:"invitationCode"`
	}](request)
	if err != nil {
		return err
	}
	visitor, secret, err := api.useCases.Sessions.Open(request.Context(), api.sessionSecret(request), body.DisplayName, body.InvitationCode, api.networkAddress(request))
	if err != nil {
		return err
	}
	api.setGuestCookie(response, secret)
	return writeJSON(response, http.StatusOK, struct {
		GuestID     string `json:"guestId"`
		DisplayName string `json:"displayName"`
		CanChat     bool   `json:"canChat"`
	}{visitor.ID, visitor.DisplayName, api.useCases.Eligibility.MayTalk(visitor)})
}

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

// identify is for pages that ask who is there only when the show has tickets.
func (api *API) identify(request *http.Request) application.Identify {
	return func(ctx context.Context) (string, error) {
		visitor, err := api.useCases.Sessions.Authenticate(ctx, api.sessionSecret(request))
		return visitor.ID, err
	}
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
	if err := api.useCases.Tables.LeaveSeat(request.Context(), visitor, request.PathValue("tableId")); err != nil {
		return err
	}
	writeNothing(response)
	return nil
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
	if err := api.useCases.Requests.Put(request.Context(), application.SongRequest{
		ShowID: request.PathValue("showId"), GuestID: visitor.ID, PerformanceID: body.PerformanceID, DedicationKey: body.DedicationKey,
	}); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}

func (api *API) blockGuest(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return api.setBlocked(response, request, visitor, true)
}

func (api *API) unblockGuest(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return api.setBlocked(response, request, visitor, false)
}

func (api *API) setBlocked(response http.ResponseWriter, request *http.Request, visitor guest.Guest, isBlocked bool) error {
	if err := api.useCases.Moderation.SetBlocked(request.Context(), visitor.ID, request.PathValue("guestId"), isBlocked); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}

func (api *API) reportMessage(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		ChatMessageID string `json:"chatMessageId"`
		Reason        string `json:"reason"`
	}](request)
	if err != nil {
		return err
	}
	if err := api.useCases.Moderation.Report(request.Context(), visitor.ID, body.ChatMessageID, body.Reason); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}

type ticketStub struct {
	ShowID               string      `json:"showId"`
	ShowTitle            string      `json:"showTitle"`
	StartsAtMilliseconds int64       `json:"startsAtMilliseconds"`
	SceneryKey           string      `json:"sceneryKey"`
	AccentColor          string      `json:"accentColor"`
	TableNumber          int         `json:"tableNumber,omitempty"`
	ChairNumber          int         `json:"chairNumber,omitempty"`
	IsRemembered         bool        `json:"isRemembered"`
	Songs                []heardSong `json:"songs"`
}

type heardSong struct {
	Title  string `json:"title"`
	Artist string `json:"artist"`
}

func (api *API) listTicketStubs(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	stubs, err := api.useCases.TicketStubs.ListFor(request.Context(), visitor.ID)
	if err != nil {
		return err
	}
	bodies := make([]ticketStub, len(stubs))
	for index, stub := range stubs {
		songs := make([]heardSong, len(stub.Songs))
		for position, song := range stub.Songs {
			songs[position] = heardSong(song)
		}
		bodies[index] = ticketStub{stub.ShowID, stub.ShowTitle, stub.StartsAt.UnixMilli(), stub.SceneryKey, stub.AccentColor, stub.TableNumber, stub.ChairNumber, stub.IsRemembered, songs}
	}
	return writeJSON(response, http.StatusOK, struct {
		TicketStubs []ticketStub `json:"ticketStubs"`
	}{bodies})
}

type moment struct {
	AtMilliseconds int64               `json:"atMilliseconds"`
	Pulse          contracts.RoomPulse `json:"pulse"`
}

func (api *API) readMemory(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	memory, err := api.useCases.Memories.Relive(request.Context(), request.PathValue("showId"), visitor.ID)
	if err != nil {
		return err
	}
	return writeMemory(response, memory)
}

func writeMemory(response http.ResponseWriter, memory application.Memory) error {
	cues, moments := make([]contracts.StageCue, len(memory.Cues)), make([]moment, len(memory.Moments))
	for index, cue := range memory.Cues {
		cues[index] = contractmapping.Cue(cue)
	}
	for index, felt := range memory.Moments {
		moments[index] = moment{felt.At.UnixMilli(), contractmapping.Pulse(felt)}
	}
	return writeJSON(response, http.StatusOK, struct {
		Content contracts.StageContent `json:"content"`
		Cues    []contracts.StageCue   `json:"cues"`
		Moments []moment               `json:"moments"`
	}{contractmapping.Content(memory.Timeline), cues, moments})
}

type backstageShow struct {
	ShowID      string `json:"showId"`
	Title       string `json:"title"`
	Revision    int64  `json:"revision"`
	ConductedBy string `json:"conductedBy"`
}

func (api *API) readBackstage(response http.ResponseWriter, request *http.Request) error {
	totals, err := api.useCases.Backstage.Read(request.Context())
	if err != nil {
		return err
	}
	shows := slices.Grow([]backstageShow{}, len(totals.Shows))
	for _, item := range totals.Shows {
		shows = append(shows, backstageShow(item))
	}
	servers := slices.Grow([]contracts.InstanceStatus{}, len(totals.RealtimeServers))
	for _, server := range totals.RealtimeServers {
		servers = append(servers, contracts.InstanceStatus{
			InstanceID: server.InstanceID, Connections: server.Connections, MessagesPerSecond: server.MessagesPerSec,
			DriftP95Milliseconds: server.DriftP95.Milliseconds(), LoadLevel: server.LoadSheddingStep, ReportedAtMilliseconds: server.ReportedAt.UnixMilli(),
		})
	}
	return writeJSON(response, http.StatusOK, struct {
		MeasuredAtMilliseconds      int64                      `json:"measuredAtMilliseconds"`
		DirectorInstance            string                     `json:"directorInstance"`
		IsRealtimeKnown             bool                       `json:"isRealtimeKnown"`
		OutboxBacklog               int64                      `json:"outboxBacklog"`
		OldestUnsentMilliseconds    int64                      `json:"oldestUnsentMilliseconds"`
		DatabaseLatencyMilliseconds float64                    `json:"databaseLatencyMilliseconds"`
		Shows                       []backstageShow            `json:"shows"`
		RealtimeServers             []contracts.InstanceStatus `json:"realtimeServers"`
	}{
		totals.MeasuredAt.UnixMilli(), totals.DirectorInstance, totals.IsRealtimeKnown, totals.OutboxBacklog,
		totals.OldestUnsentAge.Milliseconds(), float64(totals.DatabaseLatency.Microseconds()) / 1000, shows, servers,
	})
}
