// Package httpapi is the public HTTP API described in contracts/openapi.yaml.
package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/shared/go/resilience"
)

type UseCases struct {
	Shows         application.ShowQueries
	Sessions      application.GuestSessions
	Admissions    application.AdmitGuest
	Tables        application.Tables
	Requests      application.SongRequests
	GuestSongs    application.GuestSongs
	MusicLinks    application.MusicLinks
	Moderation    application.Moderation
	ChatHistory   application.ChatHistory
	Voice         *application.Voice // nil when no voice server is configured
	BoxOffice     application.BoxOffice
	Points        application.Points
	House         application.House
	StaffSessions application.StaffSessions
	Recordings    application.Recordings
	Composer      application.Composer
	Rooms         application.Rooms
	TicketStubs   application.TicketStubReader
	Memories      application.Memories
	Notices       application.Notices
	Mailboxes     application.Mailboxes
	Devices       application.Devices
	Favourites    application.Favourites
	Diary         application.ListeningDiary
	SongSearch    application.SongSearch
	Seasons       application.Seasons
	Themes        application.Themes
	Statistics    application.Statistics
	Backstage     application.BackstageReader
	Eligibility   guest.ChatEligibility
	Clock         application.Clock
}

type Settings struct {
	IsSecure            bool // the site is served over HTTPS
	TrustsProxyHeaders  bool
	ReadConcurrency     int
	WriteConcurrency    int
	EntranceConcurrency int
	StaffConcurrency    int
	MailConcurrency     int
	LinkConcurrency     int
}

const (
	requestTimeout   = 5 * time.Second
	maximumBodyBytes = 16 << 10
	// A music room with every song and every caption.
	maximumStaffBodyBytes = 64 << 10
	bulkheadWait          = 500 * time.Millisecond
	readHeaderTimeout     = 5 * time.Second
	idleTimeout           = 60 * time.Second
	writeTimeout          = 15 * time.Second
	maximumHeaderBytes    = 16 << 10
	contentSecurityRule   = "default-src 'none'; frame-ancestors 'none'"
)

type API struct {
	useCases UseCases
	settings Settings
	logger   *slog.Logger
	metrics  Metrics
}

// group separates kinds of work: a rush for seats must not block the entrance.
type group string

const (
	groupRead     group = "read"
	groupWrite    group = "write"
	groupEntrance group = "entrance"
	groupStaff    group = "staff"
	// groupMail waits for another server, and must not keep places others need.
	groupMail group = "mail"
	// groupLinks waits for the places that have music.
	groupLinks group = "links"
)

func (group group) maximumBodyBytes() int64 {
	if group == groupStaff {
		return maximumStaffBodyBytes
	}
	return maximumBodyBytes
}

type route struct {
	method  string
	path    string
	group   group
	handler func(*API, http.ResponseWriter, *http.Request) error
}

var routes = []route{
	{http.MethodPost, "/api/v1/guest-sessions", groupEntrance, (*API).openGuestSession},
	{http.MethodGet, "/api/v1/shows", groupRead, (*API).listShows},
	{http.MethodGet, "/api/v1/shows/{showId}", groupRead, (*API).readShow},
	{http.MethodGet, "/api/v1/seasons", groupRead, (*API).listSeasons},
	{http.MethodGet, "/api/v1/themes", groupRead, (*API).listThemes},
	{http.MethodGet, "/api/v1/shows/{showId}/stage", groupRead, (*API).readStage},
	{http.MethodGet, "/api/v1/shows/{showId}/set-list", groupRead, (*API).readSetList},
	{http.MethodGet, "/api/v1/shows/{showId}/calendar.ics", groupRead, (*API).downloadCalendar},
	{http.MethodPost, "/api/v1/shows/{showId}/admissions", groupEntrance, asGuest((*API).admitGuest)},
	{http.MethodPost, "/api/v1/shows/{showId}/tables", groupWrite, asGuest((*API).openTable)},
	{http.MethodGet, "/api/v1/table-invitations/{inviteCode}", groupRead, (*API).readInvitation},
	{http.MethodPut, "/api/v1/tables/{tableId}/seat", groupWrite, asGuest((*API).takeSeat)},
	{http.MethodDelete, "/api/v1/tables/{tableId}/seat", groupWrite, asGuest((*API).leaveSeat)},
	{http.MethodPost, "/api/v1/tables/{tableId}/voice-access", groupWrite, asGuest((*API).openVoice)},
	{http.MethodGet, "/api/v1/shows/{showId}/song-request", groupRead, asGuest((*API).readRequestBook)},
	{http.MethodPut, "/api/v1/shows/{showId}/song-request", groupWrite, asGuest((*API).requestSong)},
	{http.MethodGet, "/api/v1/shows/{showId}/guest-songs", groupRead, asGuest((*API).readGuestSongs)},
	{http.MethodPost, "/api/v1/shows/{showId}/guest-songs", groupLinks, asGuest((*API).askForSong)},
	{http.MethodPost, "/api/v1/shows/{showId}/guest-songs/links", groupLinks, asGuest((*API).lookUpLink)},
	{http.MethodDelete, "/api/v1/shows/{showId}/guest-songs/{requestId}", groupWrite, asGuest((*API).takeBackSong)},
	{http.MethodPut, "/api/v1/blocked-guests/{guestId}", groupWrite, asGuest((*API).blockGuest)},
	{http.MethodDelete, "/api/v1/blocked-guests/{guestId}", groupWrite, asGuest((*API).unblockGuest)},
	{http.MethodPost, "/api/v1/chat-reports", groupWrite, asGuest((*API).reportMessage)},
	{http.MethodGet, "/api/v1/shows/{showId}/chat-messages", groupRead, asGuest((*API).readChatHistory)},
	{http.MethodGet, "/api/v1/tickets", groupRead, asGuestOr(noTickets, (*API).listTickets)},
	{http.MethodGet, "/api/v1/ticket-stubs", groupRead, asGuest((*API).listTicketStubs)},
	{http.MethodGet, "/api/v1/shows/{showId}/memory", groupRead, asGuest((*API).readMemory)},
	{http.MethodGet, "/api/v1/wallet", groupRead, asGuest((*API).readWallet)},
	{http.MethodPost, "/api/v1/wallet/welcome-gift", groupWrite, asGuest((*API).takeWelcomeGift)},
	{http.MethodPost, "/api/v1/wallet/voucher-redemptions", groupWrite, asGuest((*API).redeemVoucher)},
	{http.MethodGet, "/api/v1/shows/{showId}/ticket-sale", groupRead, asGuest((*API).readTicketSale)},
	{http.MethodPut, "/api/v1/ticket-orders/{orderId}", groupWrite, asGuest((*API).buyTicket)},
	{http.MethodGet, "/api/v1/ticket-orders/{orderId}", groupRead, asGuest((*API).readTicketOrder)},
	{http.MethodDelete, "/api/v1/ticket-orders/{orderId}", groupWrite, asGuest((*API).returnTicket)},
	{http.MethodGet, "/api/v1/notices", groupRead, asGuestOr(noNotices, (*API).listNotices)},
	{http.MethodPost, "/api/v1/notices/seen", groupWrite, asGuest((*API).markNoticesSeen)},
	{http.MethodGet, "/api/v1/show-wishes", groupRead, asGuestOr(noWishes, (*API).listWishes)},
	{http.MethodPut, "/api/v1/shows/{showId}/wish", groupWrite, asGuest((*API).putWish)},
	{http.MethodDelete, "/api/v1/shows/{showId}/wish", groupWrite, asGuest((*API).removeWish)},
	{http.MethodGet, "/api/v1/songs", groupRead, (*API).searchSongs},
	{http.MethodGet, "/api/v1/favourite-songs", groupRead, asGuestOr(noFavourites, (*API).listFavourites)},
	{http.MethodDelete, "/api/v1/favourite-songs/{favouriteSongId}", groupWrite, asGuest((*API).dropFavourite)},
	{http.MethodGet, "/api/v1/shows/{showId}/favourite-songs", groupRead, asGuestOr(noFavourites, (*API).listFavouritesOfShow)},
	{http.MethodPut, "/api/v1/shows/{showId}/favourite-songs/{performanceId}", groupWrite, asGuest((*API).likeSong)},
	{http.MethodGet, "/api/v1/listening-diary", groupRead, asGuestOr(emptyDiary, (*API).readDiary)},
	{http.MethodPut, "/api/v1/listening-diary", groupWrite, asGuest((*API).switchDiary)},
	{http.MethodDelete, "/api/v1/listening-diary", groupWrite, asGuest((*API).clearDiary)},
	{http.MethodDelete, "/api/v1/listening-diary/songs/{heardSongId}", groupWrite, asGuest((*API).removeHeardSong)},
	{http.MethodPut, "/api/v1/listening-diary/songs/{heardSongId}/favourite", groupWrite, asGuest((*API).likeHeardSong)},
	{http.MethodGet, "/api/v1/mailbox", groupRead, asGuestOr(noMailbox, (*API).readMailbox)},
	{http.MethodPut, "/api/v1/mailbox", groupMail, asGuest((*API).putMailbox)},
	{http.MethodDelete, "/api/v1/mailbox", groupWrite, asGuest((*API).removeMailbox)},
	{http.MethodPost, "/api/v1/mailbox/confirmation", groupWrite, asGuest((*API).confirmMailbox)},
	{http.MethodPost, "/api/v1/mailbox/cancellation", groupWrite, (*API).cancelMail},
	{http.MethodGet, "/api/v1/push", groupRead, (*API).readPushKey},
	{http.MethodPut, "/api/v1/push/device", groupMail, asGuest((*API).putDevice)},
	{http.MethodPost, "/api/v1/push/device/removal", groupWrite, asGuest((*API).removeDevice)},
	{http.MethodPost, "/api/v1/staff/session", groupStaff, (*API).openStaffSession},
	{http.MethodGet, "/api/v1/staff/session", groupStaff, asStaff(staff.ViewHouse, (*API).readStaffSession)},
	{http.MethodDelete, "/api/v1/staff/session", groupStaff, (*API).closeStaffSession},
	{http.MethodGet, "/api/v1/staff/shows", groupStaff, asStaff(staff.ViewHouse, (*API).listHouse)},
	{http.MethodPost, "/api/v1/staff/shows", groupStaff, asStaff(staff.ScheduleShows, (*API).scheduleShow)},
	{http.MethodPut, "/api/v1/staff/shows/{showId}/ticket-sale", groupStaff, asStaff(staff.SellTickets, (*API).putTicketSale)},
	{http.MethodPost, "/api/v1/staff/shows/{showId}/cancellation", groupStaff, asStaff(staff.CancelShows, (*API).cancelShow)},
	{http.MethodGet, "/api/v1/staff/shows/{showId}/statistics", groupStaff, asStaff(staff.ViewHouse, (*API).readShowStatistics)},
	{http.MethodGet, "/api/v1/staff/shows/{showId}/memory", groupStaff, asStaff(staff.ViewHouse, (*API).reviewMemory)},
	{http.MethodGet, "/api/v1/staff/statistics", groupStaff, asStaff(staff.ViewHouse, (*API).readStatistics)},
	{http.MethodPost, "/api/v1/staff/links", groupStaff, asStaff(staff.ScheduleShows, (*API).lookUpLinkForStaff)},
	{http.MethodGet, "/api/v1/staff/programmes", groupStaff, asStaff(staff.ScheduleShows, (*API).listProgrammes)},
	{http.MethodPost, "/api/v1/staff/programmes", groupStaff, asStaff(staff.ScheduleShows, (*API).composeProgramme)},
	{http.MethodDelete, "/api/v1/staff/programmes/{programmeKey}", groupStaff, asStaff(staff.ScheduleShows, (*API).removeProgramme)},
	{http.MethodGet, "/api/v1/staff/rooms", groupStaff, asStaff(staff.ScheduleShows, (*API).listRooms)},
	{http.MethodPost, "/api/v1/staff/rooms", groupStaff, asStaff(staff.ScheduleShows, (*API).openRoom)},
	{http.MethodPut, "/api/v1/staff/rooms/{showId}", groupStaff, asStaff(staff.ScheduleShows, (*API).changeRoom)},
	{http.MethodPut, "/api/v1/staff/rooms/{showId}/company", groupStaff, asStaff(staff.ScheduleShows, (*API).inviteCompany)},
	{http.MethodPut, "/api/v1/staff/rooms/{showId}/guest-song-switches", groupStaff, asStaff(staff.ScheduleShows, (*API).switchGuestSongs)},
	{http.MethodDelete, "/api/v1/staff/rooms/{showId}/guest-songs/{requestId}", groupStaff, asStaff(staff.ScheduleShows, (*API).removeGuestSong)},
	{http.MethodGet, "/api/v1/staff/recordings", groupStaff, asStaff(staff.ManageRecordings, (*API).listRecordings)},
	{http.MethodPost, "/api/v1/staff/recordings", groupStaff, asStaff(staff.ManageRecordings, (*API).beginRecording)},
	{http.MethodDelete, "/api/v1/staff/recordings/{recordingId}", groupStaff, asStaff(staff.ManageRecordings, (*API).removeRecording)},
	{http.MethodPost, "/api/v1/staff/recordings/{recordingId}/upload-parts", groupStaff, asStaff(staff.ManageRecordings, (*API).signUploadParts)},
	{http.MethodPost, "/api/v1/staff/recordings/{recordingId}/completion", groupStaff, asStaff(staff.ManageRecordings, (*API).completeUpload)},
	{http.MethodPost, "/api/v1/staff/recordings/{recordingId}/retry", groupStaff, asStaff(staff.ManageRecordings, (*API).retryRecording)},
	{http.MethodGet, "/api/v1/staff/vouchers", groupStaff, asStaff(staff.CreateVouchers, (*API).listVouchers)},
	{http.MethodPost, "/api/v1/staff/vouchers", groupStaff, asStaff(staff.CreateVouchers, (*API).createVoucher)},
	{http.MethodGet, "/api/v1/staff/notice-switches", groupStaff, asStaff(staff.SwitchNotices, (*API).listNoticeSwitches)},
	{http.MethodPut, "/api/v1/staff/notice-switches", groupStaff, asStaff(staff.SwitchNotices, (*API).putNoticeSwitch)},
	{http.MethodGet, "/api/v1/staff/season-switches", groupStaff, asStaff(staff.DecorateHouse, (*API).listSeasonSwitches)},
	{http.MethodPut, "/api/v1/staff/season-switches", groupStaff, asStaff(staff.DecorateHouse, (*API).putSeasonSwitch)},
	{http.MethodGet, "/api/v1/staff/themes", groupStaff, asStaff(staff.DecorateHouse, (*API).readWardrobe)},
	{http.MethodPut, "/api/v1/staff/themes/current", groupStaff, asStaff(staff.DecorateHouse, (*API).chooseTheme)},
	{http.MethodPut, "/api/v1/staff/themes/{themeKey}", groupStaff, asStaff(staff.DecorateHouse, (*API).switchTheme)},
	{http.MethodGet, "/api/v1/staff/actions", groupStaff, asStaff(staff.ViewHouse, (*API).listActions)},
	{http.MethodGet, "/api/v1/backstage", groupRead, (*API).readBackstage},
}

func NewHandler(useCases UseCases, settings Settings, logger *slog.Logger, metrics Metrics) http.Handler {
	api := &API{useCases: useCases, settings: settings, logger: logger, metrics: metrics}
	bulkheads := map[group]*resilience.Bulkhead{
		groupRead:     resilience.NewBulkhead(settings.ReadConcurrency, bulkheadWait),
		groupWrite:    resilience.NewBulkhead(settings.WriteConcurrency, bulkheadWait),
		groupEntrance: resilience.NewBulkhead(settings.EntranceConcurrency, bulkheadWait),
		groupStaff:    resilience.NewBulkhead(settings.StaffConcurrency, bulkheadWait),
		groupMail:     resilience.NewBulkhead(settings.MailConcurrency, bulkheadWait),
		groupLinks:    resilience.NewBulkhead(settings.LinkConcurrency, bulkheadWait),
	}
	mux := http.NewServeMux()
	for _, route := range routes {
		mux.HandleFunc(route.method+" "+route.path, api.serve(route, bulkheads[route.group]))
	}
	mux.HandleFunc("/", func(response http.ResponseWriter, _ *http.Request) {
		writeProblem(response, http.StatusNotFound, "not_found", "there is nothing here")
	})
	// Refuses state-changing requests that another website makes a browser send.
	return http.NewCrossOriginProtection().Handler(mux)
}

func NewServer(address string, handler http.Handler) *http.Server {
	return &http.Server{
		Addr: address, Handler: handler, ReadHeaderTimeout: readHeaderTimeout,
		WriteTimeout: writeTimeout, IdleTimeout: idleTimeout, MaxHeaderBytes: maximumHeaderBytes,
	}
}

func (api *API) serve(route route, bulkhead *resilience.Bulkhead) http.HandlerFunc {
	return func(raw http.ResponseWriter, request *http.Request) {
		startedAt := time.Now()
		response := &statusRecorder{ResponseWriter: raw, status: http.StatusOK}
		defer func() {
			if problem := recover(); problem != nil {
				api.logger.Error("a request panicked", "route", route.path, "problem", problem)
				if !response.hasStarted {
					writeProblem(response, http.StatusInternalServerError, "internal", "something went wrong")
				}
			}
			api.metrics.Requests.WithLabelValues(route.method, route.path, statusClass(response.status)).Observe(time.Since(startedAt).Seconds())
		}()
		header := response.Header()
		header.Set("Cache-Control", "no-store")
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("Content-Security-Policy", contentSecurityRule)

		ctx, cancel := context.WithTimeout(request.Context(), requestTimeout)
		defer cancel()
		leave, err := bulkhead.Enter(ctx)
		if err == nil {
			defer leave()
			request.Body = http.MaxBytesReader(response, request.Body, route.group.maximumBodyBytes())
			err = route.handler(api, response, request.WithContext(ctx))
		}
		if err != nil {
			api.answerError(response, route, err)
		}
	}
}

type guestHandler func(*API, http.ResponseWriter, *http.Request, guest.Guest) error

func asGuest(handler guestHandler) func(*API, http.ResponseWriter, *http.Request) error {
	return func(api *API, response http.ResponseWriter, request *http.Request) error {
		visitor, err := api.useCases.Sessions.Authenticate(request.Context(), api.sessionSecret(request))
		if err != nil {
			return asUnauthenticated(err)
		}
		return handler(api, response, request, visitor)
	}
}

// asGuestOr is for questions whose answer to somebody who was never here is
// plain, so that the first visit does not begin with an error.
func asGuestOr(answerStranger func(*API) any, handler guestHandler) func(*API, http.ResponseWriter, *http.Request) error {
	known := asGuest(handler)
	return func(api *API, response http.ResponseWriter, request *http.Request) error {
		err := known(api, response, request)
		if errors.Is(err, errUnauthenticated) {
			return writeJSON(response, http.StatusOK, answerStranger(api))
		}
		return err
	}
}

type statusRecorder struct {
	http.ResponseWriter
	status     int
	hasStarted bool
}

func (recorder *statusRecorder) WriteHeader(status int) {
	recorder.status, recorder.hasStarted = status, true
	recorder.ResponseWriter.WriteHeader(status)
}

func (recorder *statusRecorder) Write(body []byte) (int, error) {
	recorder.hasStarted = true
	return recorder.ResponseWriter.Write(body)
}

func statusClass(status int) string { return string(rune('0'+status/100)) + "xx" }
