package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/moderation"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/points"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/songrequest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
	"github.com/TuanTran0168/ohlalalune/shared/go/resilience"
)

var (
	errInvalidBody     = errors.New("the request body is not what this address expects")
	errUnauthenticated = errors.New("this needs a guest session")
)

func asUnauthenticated(err error) error {
	if errors.Is(err, application.ErrGuestUnknown) {
		return errUnauthenticated
	}
	return err
}

type problem struct {
	target error
	status int
	code   string
}

// The codes are part of the contract: the lounge chooses its words by them.
var problems = []problem{
	{errInvalidBody, http.StatusBadRequest, "invalid_body"},
	{errUnauthenticated, http.StatusUnauthorized, "no_session"},
	{guest.ErrInvalidDisplayName, http.StatusBadRequest, "invalid_display_name"},
	{seating.ErrUnknownPosition, http.StatusBadRequest, "unknown_position"},
	{seating.ErrNoSuchChair, http.StatusBadRequest, "no_such_chair"},
	{seating.ErrChairTaken, http.StatusConflict, "chair_taken"},
	{seating.ErrTableFull, http.StatusConflict, "table_full"},
	{songrequest.ErrNotRequestable, http.StatusBadRequest, "not_requestable"},
	{songrequest.ErrRequestsClosed, http.StatusConflict, "requests_closed"},
	{songrequest.ErrUnknownDedication, http.StatusBadRequest, "unknown_dedication"},
	{moderation.ErrUnknownReason, http.StatusBadRequest, "unknown_reason"},
	{moderation.ErrOwnMessage, http.StatusBadRequest, "own_message"},
	{moderation.ErrTooManyBlocks, http.StatusConflict, "too_many_blocks"},
	{show.ErrAlreadyOver, http.StatusConflict, "already_over"},
	{ticketing.ErrNoSale, http.StatusNotFound, "no_ticket_sale"},
	{ticketing.ErrTicketRequired, http.StatusForbidden, "ticket_required"},
	{ticketing.ErrOrderNotFound, http.StatusNotFound, "order_not_found"},
	{ticketing.ErrAlreadyOrdered, http.StatusConflict, "already_ordered"},
	{ticketing.ErrSaleClosed, http.StatusConflict, "sale_closed"},
	{ticketing.ErrSoldOut, http.StatusConflict, "sold_out"},
	{ticketing.ErrPriceChanged, http.StatusConflict, "price_changed"},
	{ticketing.ErrTicketTorn, http.StatusConflict, "ticket_torn"},
	{ticketing.ErrTooLateToReturn, http.StatusConflict, "too_late_to_return"},
	{ticketing.ErrNothingToReturn, http.StatusConflict, "nothing_to_return"},
	{ticketing.ErrInvalidSale, http.StatusBadRequest, "invalid_sale"},
	{ticketing.ErrCapacityTooSmall, http.StatusConflict, "capacity_too_small"},
	{ticketing.ErrLoopIsFree, http.StatusConflict, "loop_is_free"},
	{ticketing.ErrSaleTooLate, http.StatusConflict, "sale_too_late"},
	{ticketing.ErrLinkedIsFree, http.StatusConflict, "linked_is_free"},
	{notice.ErrInvalidAddress, http.StatusBadRequest, "invalid_address"},
	{notice.ErrUnknownTimeZone, http.StatusBadRequest, "unknown_time_zone"},
	{notice.ErrNoMailbox, http.StatusNotFound, "no_mailbox"},
	{notice.ErrWrongCode, http.StatusConflict, "wrong_code"},
	{notice.ErrCodeOver, http.StatusConflict, "code_over"},
	{notice.ErrInvalidDevice, http.StatusBadRequest, "invalid_device"},
	{notice.ErrUnknownWish, http.StatusBadRequest, "unknown_wish"},
	{application.ErrUnknownPeriod, http.StatusBadRequest, "unknown_period"},
	{application.ErrUnknownSwitch, http.StatusNotFound, "unknown_switch"},
	{application.ErrUnknownTheme, http.StatusNotFound, "unknown_theme"},
	{application.ErrThemeIsOff, http.StatusConflict, "theme_is_off"},
	{application.ErrUsualTheme, http.StatusConflict, "usual_theme"},
	{application.ErrMailUnavailable, http.StatusServiceUnavailable, "mail_unavailable"},
	{application.ErrPushUnavailable, http.StatusServiceUnavailable, "push_unavailable"},
	{application.ErrVoucherInvalid, http.StatusNotFound, "voucher_invalid"},
	{application.ErrVoucherUsed, http.StatusConflict, "voucher_used"},
	{points.ErrInvalidVoucher, http.StatusBadRequest, "invalid_voucher_terms"},
	{recording.ErrNotFound, http.StatusNotFound, "recording_not_found"},
	{recording.ErrInvalidDetails, http.StatusBadRequest, "invalid_recording"},
	{recording.ErrRightsMissing, http.StatusBadRequest, "rights_missing"},
	{recording.ErrUploadOver, http.StatusConflict, "upload_over"},
	{recording.ErrUploadIncomplete, http.StatusConflict, "upload_incomplete"},
	{recording.ErrCannotRetry, http.StatusConflict, "cannot_retry"},
	{recording.ErrInUse, http.StatusConflict, "recording_in_use"},
	{recording.ErrNotReady, http.StatusConflict, "recording_not_ready"},
	{recording.ErrStorageFull, http.StatusConflict, "storage_full"},
	{programme.ErrInvalidDraft, http.StatusBadRequest, "invalid_programme"},
	{application.ErrTooManyProgrammes, http.StatusConflict, "too_many_programmes"},
	{application.ErrTooManyRooms, http.StatusConflict, "too_many_rooms"},
	{application.ErrRoomNotFound, http.StatusNotFound, "room_not_found"},
	{application.ErrRoomFromFile, http.StatusConflict, "room_from_file"},
	{application.ErrNoCompany, http.StatusConflict, "no_company"},
	{company.ErrInvalidSeats, http.StatusBadRequest, "invalid_seats"},
	{application.ErrUnknownLink, http.StatusBadRequest, "unknown_link"},
	{application.ErrTrackNotFound, http.StatusNotFound, "track_not_found"},
	{application.ErrProviderSilent, http.StatusServiceUnavailable, "provider_silent"},
	{application.ErrNotPlayable, http.StatusConflict, "not_playable"},
	{application.ErrGuestSongsClosed, http.StatusConflict, "guest_songs_closed"},
	{application.ErrLinksClosed, http.StatusConflict, "links_closed"},
	{application.ErrGuestHasSong, http.StatusConflict, "has_guest_song"},
	{application.ErrNotYourSong, http.StatusForbidden, "not_your_song"},
	{application.ErrSongNotInTheRoom, http.StatusNotFound, "song_not_found"},
	{show.ErrQueueFull, http.StatusConflict, "queue_full"},
	{show.ErrAlreadyWaiting, http.StatusConflict, "already_waiting"},
	{show.ErrSongLength, http.StatusBadRequest, "song_length"},
	{show.ErrNoRoomForSong, http.StatusConflict, "no_room_for_song"},
	{show.ErrNoSuchGuestSong, http.StatusNotFound, "no_such_guest_song"},
	{application.ErrRevisionConflict, http.StatusConflict, "changed_elsewhere"},
	{application.ErrProgrammeNotFound, http.StatusNotFound, "programme_not_found"},
	{application.ErrInvalidStart, http.StatusBadRequest, "invalid_start"},
	{application.ErrWrongLogin, http.StatusUnauthorized, "wrong_login"},
	{application.ErrStaffUnknown, http.StatusUnauthorized, "no_staff_session"},
	{application.ErrNotPermitted, http.StatusForbidden, "not_permitted"},
	{application.ErrShowNotFound, http.StatusNotFound, "show_not_found"},
	{application.ErrSongNotFound, http.StatusNotFound, "song_not_found"},
	{application.ErrNotInDiary, http.StatusNotFound, "song_not_found"},
	{application.ErrTooManyFavourites, http.StatusConflict, "too_many_favourites"},
	{application.ErrNotRemembered, http.StatusNotFound, "memory_not_found"},
	{application.ErrNotAttended, http.StatusForbidden, "not_attended"},
	{application.ErrTableNotFound, http.StatusNotFound, "table_not_found"},
	{application.ErrGuestUnknown, http.StatusNotFound, "guest_not_found"},
	{application.ErrMessageNotFound, http.StatusNotFound, "message_not_found"},
	{application.ErrUnknownScope, http.StatusBadRequest, "invalid_scope"},
	{application.ErrShowOver, http.StatusGone, "show_over"},
	{application.ErrDoorsClosed, http.StatusConflict, "doors_closed"},
	{application.ErrNotSeated, http.StatusForbidden, "not_seated"},
	{application.ErrMayNotTalk, http.StatusForbidden, "may_not_talk"},
	{application.ErrRateLimited, http.StatusTooManyRequests, "rate_limited"},
	{application.ErrVoiceUnavailable, http.StatusServiceUnavailable, "voice_unavailable"},
	{resilience.ErrBulkheadFull, http.StatusServiceUnavailable, "busy"},
	{context.DeadlineExceeded, http.StatusServiceUnavailable, "busy"},
}

const retryAfterSeconds = "2"

func (api *API) answerError(response http.ResponseWriter, route route, err error) {
	if errors.Is(err, context.Canceled) {
		return // the guest left; nobody reads the answer
	}
	for _, known := range problems {
		if errors.Is(err, known.target) {
			if known.status == http.StatusServiceUnavailable || known.status == http.StatusTooManyRequests {
				response.Header().Set("Retry-After", retryAfterSeconds)
			}
			writeProblem(response, known.status, known.code, known.target.Error())
			return
		}
	}
	api.logger.Error("a request failed", "method", route.method, "route", route.path, "error", err)
	writeProblem(response, http.StatusInternalServerError, "internal", "something went wrong")
}

func writeProblem(response http.ResponseWriter, status int, code, message string) {
	_ = writeJSON(response, status, struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	}{code, message})
}

func writeJSON(response http.ResponseWriter, status int, body any) error {
	encoded, err := json.Marshal(body)
	if err != nil {
		return err
	}
	response.Header().Set("Content-Type", "application/json")
	response.WriteHeader(status)
	_, _ = response.Write(encoded) // a failed write means the guest left
	return nil
}

func writeNothing(response http.ResponseWriter) { response.WriteHeader(http.StatusNoContent) }

func readJSON[Body any](request *http.Request) (Body, error) {
	var body Body
	decoder := json.NewDecoder(request.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&body); err != nil {
		return body, errInvalidBody
	}
	if decoder.More() {
		return body, errInvalidBody
	}
	return body, nil
}
