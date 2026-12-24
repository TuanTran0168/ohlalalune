package httpapi

import (
	"net/http"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/points"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

const (
	staffCookieName       = "ohlalalune_staff"
	secureStaffCookieName = "__Host-ohlalalune_staff"
)

type staffHandler func(*API, http.ResponseWriter, *http.Request, staff.Member) error

// asStaff is written next to every route of the staff, so a route without a
// permission cannot be added by forgetting one.
func asStaff(permission staff.Permission, handler staffHandler) func(*API, http.ResponseWriter, *http.Request) error {
	return func(api *API, response http.ResponseWriter, request *http.Request) error {
		member, err := api.useCases.StaffSessions.Authenticate(request.Context(), api.staffSecret(request))
		if err != nil {
			return err
		}
		if !member.May(permission) {
			return application.ErrNotPermitted
		}
		return handler(api, response, request, member)
	}
}

func (api *API) staffCookieName() string {
	if api.settings.IsSecure {
		return secureStaffCookieName
	}
	return staffCookieName
}

func (api *API) staffSecret(request *http.Request) string {
	cookie, err := request.Cookie(api.staffCookieName())
	if err != nil {
		return ""
	}
	return cookie.Value
}

func (api *API) setStaffCookie(response http.ResponseWriter, secret string, lifetime time.Duration) {
	maximumAge := int(lifetime.Seconds())
	if lifetime == 0 {
		maximumAge = -1 // removes the cookie
	}
	http.SetCookie(response, &http.Cookie{
		Name: api.staffCookieName(), Value: secret, Path: "/", MaxAge: maximumAge,
		HttpOnly: true, Secure: api.settings.IsSecure, SameSite: http.SameSiteStrictMode,
	})
}

type memberBody struct {
	Username    string             `json:"username"`
	Role        string             `json:"role"`
	Permissions []staff.Permission `json:"permissions"`
}

func (api *API) openStaffSession(response http.ResponseWriter, request *http.Request) error {
	body, err := readJSON[struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}](request)
	if err != nil {
		return err
	}
	member, secret, err := api.useCases.StaffSessions.Open(request.Context(), body.Username, body.Password, api.networkAddress(request))
	if err != nil {
		return err
	}
	api.setStaffCookie(response, secret, staff.SessionLifetime)
	return api.writeMember(response, member)
}

func (api *API) readStaffSession(response http.ResponseWriter, _ *http.Request, member staff.Member) error {
	return api.writeMember(response, member)
}

func (api *API) writeMember(response http.ResponseWriter, member staff.Member) error {
	return writeJSON(response, http.StatusOK, memberBody{member.Username, string(member.Role), member.Permissions()})
}

func (api *API) closeStaffSession(response http.ResponseWriter, request *http.Request) error {
	if err := api.useCases.StaffSessions.Close(request.Context(), api.staffSecret(request)); err != nil {
		return err
	}
	api.setStaffCookie(response, "", 0)
	writeNothing(response)
	return nil
}

type saleTermsBody struct {
	PricePoints int64 `json:"pricePoints"`
	PriceVND    int64 `json:"priceVnd,omitempty"`
	Capacity    int   `json:"capacity"`
	IsOpen      bool  `json:"isOpen"`
}

func (body saleTermsBody) terms() application.SaleTerms {
	return application.SaleTerms{Points: body.PricePoints, VND: body.PriceVND, Capacity: body.Capacity, IsOpen: body.IsOpen}
}

type houseSale struct {
	saleTermsBody
	Held      int `json:"held"`
	Awaiting  int `json:"awaiting"`
	Issued    int `json:"issued"`
	Admitted  int `json:"admitted"`
	Refunding int `json:"refunding"`
	// RefundFailed tickets have to be paid back by hand.
	RefundFailed int `json:"refundFailed"`
}

type houseShow struct {
	ShowID               string     `json:"showId"`
	Title                string     `json:"title"`
	Mode                 string     `json:"mode"`
	Status               string     `json:"status"`
	IsOver               bool       `json:"isOver"`
	StartsAtMilliseconds int64      `json:"startsAtMilliseconds"`
	DurationMilliseconds int64      `json:"durationMilliseconds"`
	SceneryKey           string     `json:"sceneryKey"`
	CanSellTickets       bool       `json:"canSellTickets"`
	TicketSale           *houseSale `json:"ticketSale,omitempty"`
}

func (api *API) listHouse(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	items, err := api.useCases.House.Shows(request.Context())
	if err != nil {
		return err
	}
	now := api.useCases.Clock.Now()
	shows := make([]houseShow, len(items))
	for index, item := range items {
		timeline := item.Timeline
		canSell := !item.HasHiddenVideo && ticketing.CheckSellable(timeline, nil) == nil
		shows[index] = houseShow{
			ShowID: timeline.ShowID, Title: timeline.Title, Mode: string(timeline.Mode), Status: string(timeline.Status), IsOver: timeline.IsOver(now),
			StartsAtMilliseconds: timeline.StartsAt.UnixMilli(), DurationMilliseconds: timeline.TotalDuration().Milliseconds(),
			SceneryKey: timeline.Resolve(now).SceneryKey, CanSellTickets: canSell && (item.Sale != nil || ticketing.CheckBeginning(timeline, now) == nil),
		}
		if sale := item.Sale; sale != nil {
			shows[index].TicketSale = &houseSale{
				saleTermsBody{sale.Points, sale.VND, sale.Capacity, sale.IsOpen}, sale.Held, item.Awaiting, item.Issued, item.Admitted, item.Refunding, item.RefundFailed,
			}
		}
	}
	return writeJSON(response, http.StatusOK, struct {
		ServerTimeMilliseconds int64       `json:"serverTimeMilliseconds"`
		AcceptsCards           bool        `json:"acceptsCards"`
		Shows                  []houseShow `json:"shows"`
	}{now.UnixMilli(), api.useCases.House.AcceptsCards, shows})
}

func (api *API) scheduleShow(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[struct {
		ProgrammeKey         string         `json:"programmeKey"`
		StartsAtMilliseconds int64          `json:"startsAtMilliseconds"`
		TicketSale           *saleTermsBody `json:"ticketSale"`
	}](request)
	if err != nil {
		return err
	}
	var terms *application.SaleTerms
	if body.TicketSale != nil {
		agreed := body.TicketSale.terms()
		terms = &agreed
	}
	timeline, err := api.useCases.House.Schedule(request.Context(), member, body.ProgrammeKey, time.UnixMilli(body.StartsAtMilliseconds).UTC(), terms)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusCreated, struct {
		ShowID string `json:"showId"`
	}{timeline.ShowID})
}

func (api *API) putTicketSale(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[saleTermsBody](request)
	if err != nil {
		return err
	}
	if err := api.useCases.House.Sell(request.Context(), member, request.PathValue("showId"), body.terms()); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}

func (api *API) cancelShow(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	if _, err := api.useCases.House.Cancel(request.Context(), member, request.PathValue("showId")); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}

type failedRefundBody struct {
	OrderID              string `json:"orderId"`
	ShowTitle            string `json:"showTitle"`
	PriceVND             int64  `json:"priceVnd"`
	FailedAtMilliseconds int64  `json:"failedAtMilliseconds"`
}

func (api *API) listFailedRefunds(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	found, err := api.useCases.House.FailedRefunds(request.Context())
	if err != nil {
		return err
	}
	refunds := make([]failedRefundBody, len(found))
	for index, failed := range found {
		refunds[index] = failedRefundBody{failed.Order.ID, failed.ShowTitle, failed.Order.VND, failed.Order.ChangedAt.UnixMilli()}
	}
	return writeJSON(response, http.StatusOK, struct {
		FailedRefunds []failedRefundBody `json:"failedRefunds"`
	}{refunds})
}

func (api *API) repayTicket(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	id, err := orderID(request)
	if err != nil {
		return err
	}
	if err := api.useCases.House.Repay(request.Context(), member, id); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}

type plannedEvening struct {
	ProgrammeKey         string   `json:"programmeKey"`
	Title                string   `json:"title"`
	SceneryKeys          []string `json:"sceneryKeys"`
	DurationMilliseconds int64    `json:"durationMilliseconds"`
	SongTitles           []string `json:"songTitles"`
	CanSellTickets       bool     `json:"canSellTickets"`
	IsComposed           bool     `json:"isComposed,omitempty"`
}

func (api *API) listProgrammes(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	evenings, err := api.useCases.House.Programmes(request.Context())
	if err != nil {
		return err
	}
	programmes := make([]plannedEvening, len(evenings))
	for index, evening := range evenings {
		timeline := evening.Timeline
		programmes[index] = plannedEvening{
			evening.Key, timeline.Title, timeline.SceneryKeys, timeline.TotalDuration().Milliseconds(), songTitles(timeline), evening.Objection == nil, evening.IsComposed,
		}
	}
	return writeJSON(response, http.StatusOK, struct {
		Programmes []plannedEvening `json:"programmes"`
	}{programmes})
}

type voucherBody struct {
	Code                  string `json:"code"`
	Points                int64  `json:"points"`
	MaximumUses           int    `json:"maximumUses"`
	Used                  int    `json:"used"`
	ExpiresAtMilliseconds int64  `json:"expiresAtMilliseconds"`
}

func voucherBodyOf(voucher points.Voucher) voucherBody {
	return voucherBody{voucher.Code, voucher.Points, voucher.MaximumUses, voucher.Used, voucher.ExpiresAt.UnixMilli()}
}

func (api *API) listVouchers(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	found, err := api.useCases.House.Vouchers(request.Context())
	if err != nil {
		return err
	}
	vouchers := make([]voucherBody, len(found))
	for index, voucher := range found {
		vouchers[index] = voucherBodyOf(voucher)
	}
	return writeJSON(response, http.StatusOK, struct {
		Vouchers []voucherBody `json:"vouchers"`
	}{vouchers})
}

func (api *API) createVoucher(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[struct {
		Points                int64 `json:"points"`
		MaximumUses           int   `json:"maximumUses"`
		ExpiresAtMilliseconds int64 `json:"expiresAtMilliseconds"`
	}](request)
	if err != nil {
		return err
	}
	voucher, err := api.useCases.House.CreateVoucher(request.Context(), member, body.Points, body.MaximumUses, time.UnixMilli(body.ExpiresAtMilliseconds).UTC())
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusCreated, voucherBodyOf(voucher))
}

type actionBody struct {
	Username              string         `json:"username"`
	Action                string         `json:"action"`
	Subject               string         `json:"subject"`
	Details               map[string]any `json:"details"`
	CreatedAtMilliseconds int64          `json:"createdAtMilliseconds"`
}

func (api *API) listActions(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	found, err := api.useCases.House.Actions(request.Context())
	if err != nil {
		return err
	}
	actions := make([]actionBody, len(found))
	for index, action := range found {
		actions[index] = actionBody{action.Username, action.Action, action.Subject, action.Details, action.CreatedAt.UnixMilli()}
	}
	return writeJSON(response, http.StatusOK, struct {
		Actions []actionBody `json:"actions"`
	}{actions})
}
