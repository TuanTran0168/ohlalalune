package httpapi

import (
	"errors"
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

type noticeBody struct {
	NoticeID              string `json:"noticeId"`
	Kind                  string `json:"kind"`
	ShowID                string `json:"showId"`
	ShowTitle             string `json:"showTitle"`
	SongTitle             string `json:"songTitle,omitempty"`
	StartsAtMilliseconds  int64  `json:"startsAtMilliseconds"`
	CreatedAtMilliseconds int64  `json:"createdAtMilliseconds"`
	IsSeen                bool   `json:"isSeen"`
}

type noticesBody struct {
	Notices []noticeBody `json:"notices"`
}

func noNotices(*API) any { return noticesBody{[]noticeBody{}} }

func (api *API) listNotices(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	listed, err := api.useCases.Notices.List(request.Context(), visitor)
	if err != nil {
		return err
	}
	bodies := make([]noticeBody, len(listed))
	for index, item := range listed {
		bodies[index] = noticeBody{item.ID, string(item.Kind), item.ShowID, item.ShowTitle, item.Subject, item.StartsAt.UnixMilli(), item.CreatedAt.UnixMilli(), item.IsSeen}
	}
	return writeJSON(response, http.StatusOK, noticesBody{bodies})
}

func (api *API) markNoticesSeen(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return answerNothing(response, api.useCases.Notices.MarkSeen(request.Context(), visitor))
}

type wishBody struct {
	ShowID string `json:"showId"`
	Wish   string `json:"wish"`
}

type wishesBody struct {
	Wishes []wishBody `json:"wishes"`
}

func noWishes(*API) any { return wishesBody{[]wishBody{}} }

func (api *API) listWishes(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	wishes, err := api.useCases.Notices.Wishes(request.Context(), visitor)
	if err != nil {
		return err
	}
	bodies := make([]wishBody, len(wishes))
	for index, wish := range wishes {
		bodies[index] = wishBody{wish.ShowID, string(wish.Wish)}
	}
	return writeJSON(response, http.StatusOK, wishesBody{bodies})
}

func (api *API) putWish(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		Wish string `json:"wish"`
	}](request)
	if err != nil {
		return err
	}
	wish := application.ShowWish{ShowID: request.PathValue("showId"), Wish: notice.Wish(body.Wish)}
	return answerNothing(response, api.useCases.Notices.Ask(request.Context(), visitor, wish))
}

func (api *API) removeWish(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return answerNothing(response, api.useCases.Notices.TakeBack(request.Context(), visitor, request.PathValue("showId")))
}

type mailboxBody struct {
	// IsOffered is false where no mail server is connected.
	IsOffered   bool   `json:"isOffered"`
	Address     string `json:"address,omitempty"`
	IsConfirmed bool   `json:"isConfirmed"`
}

func noMailbox(api *API) any { return mailboxBody{IsOffered: api.useCases.Mailboxes.IsOffered()} }

func (api *API) readMailbox(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	mailbox, err := api.useCases.Mailboxes.Find(request.Context(), visitor)
	if err != nil && !errors.Is(err, notice.ErrNoMailbox) {
		return err
	}
	return writeJSON(response, http.StatusOK, mailboxBody{api.useCases.Mailboxes.IsOffered(), mailbox.Address, mailbox.IsConfirmed})
}

func (api *API) putMailbox(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		Address  string `json:"address"`
		TimeZone string `json:"timeZone"`
	}](request)
	if err != nil {
		return err
	}
	return answerNothing(response, api.useCases.Mailboxes.Put(request.Context(), visitor, body.Address, body.TimeZone, api.networkAddress(request)))
}

type codeBody struct {
	Code string `json:"code"`
}

func (api *API) confirmMailbox(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[codeBody](request)
	if err != nil {
		return err
	}
	return answerNothing(response, api.useCases.Mailboxes.Confirm(request.Context(), visitor, body.Code))
}

func (api *API) removeMailbox(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	return answerNothing(response, api.useCases.Mailboxes.Remove(request.Context(), visitor))
}

// cancelMail needs no session: whoever holds a letter may end them.
func (api *API) cancelMail(response http.ResponseWriter, request *http.Request) error {
	body, err := readJSON[codeBody](request)
	if err != nil {
		return err
	}
	return answerNothing(response, api.useCases.Mailboxes.Cancel(request.Context(), body.Code, api.networkAddress(request)))
}

// readPushKey answers without a key where nothing is pushed.
func (api *API) readPushKey(response http.ResponseWriter, _ *http.Request) error {
	return writeJSON(response, http.StatusOK, struct {
		PublicKey string `json:"publicKey,omitempty"`
	}{api.useCases.Devices.PublicKey()})
}

func (api *API) putDevice(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		Endpoint  string `json:"endpoint"`
		PublicKey string `json:"publicKey"`
		Secret    string `json:"secret"`
		TimeZone  string `json:"timeZone"`
	}](request)
	if err != nil {
		return err
	}
	device := notice.Device{Endpoint: body.Endpoint, PublicKey: body.PublicKey, Secret: body.Secret, TimeZone: body.TimeZone}
	return answerNothing(response, api.useCases.Devices.Put(request.Context(), visitor, device))
}

func (api *API) removeDevice(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		Endpoint string `json:"endpoint"`
	}](request)
	if err != nil {
		return err
	}
	return answerNothing(response, api.useCases.Devices.Remove(request.Context(), visitor, body.Endpoint))
}

type switchBody struct {
	Kind    string `json:"kind"`
	Channel string `json:"channel"`
	IsOn    bool   `json:"isOn"`
}

func (api *API) listNoticeSwitches(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	states, err := api.useCases.House.NoticeSwitches(request.Context())
	if err != nil {
		return err
	}
	bodies := make([]switchBody, len(states))
	for index, state := range states {
		bodies[index] = switchBody{string(state.Kind), string(state.Channel), state.IsOn}
	}
	return writeJSON(response, http.StatusOK, struct {
		HasMailServer bool         `json:"hasMailServer"`
		IsPushOn      bool         `json:"isPushOn"`
		Switches      []switchBody `json:"switches"`
	}{api.useCases.Mailboxes.IsOffered(), api.useCases.Devices.PublicKey() != "", bodies})
}

func (api *API) putNoticeSwitch(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[switchBody](request)
	if err != nil {
		return err
	}
	changed := notice.Switch{Kind: notice.Kind(body.Kind), Channel: notice.Channel(body.Channel)}
	return answerNothing(response, api.useCases.House.SwitchNotice(request.Context(), member, changed, body.IsOn))
}

func answerNothing(response http.ResponseWriter, err error) error {
	if err == nil {
		writeNothing(response)
	}
	return err
}
