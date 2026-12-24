package httpapi

import (
	"net/http"

	"github.com/google/uuid"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

func (api *API) readWallet(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	balance, err := api.useCases.Points.Balance(request.Context(), visitor)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, struct {
		Points         int64 `json:"points"`
		HasWelcomeGift bool  `json:"hasWelcomeGift"`
	}{balance.Points, balance.HasWelcomeGift})
}

func (api *API) takeWelcomeGift(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	if err := api.useCases.Points.Welcome(request.Context(), visitor); err != nil {
		return err
	}
	response.WriteHeader(http.StatusAccepted) // the wallet adds the points in a moment
	return nil
}

func (api *API) redeemVoucher(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		Code string `json:"code"`
	}](request)
	if err != nil {
		return err
	}
	points, err := api.useCases.Points.Redeem(request.Context(), visitor, body.Code, api.networkAddress(request))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusAccepted, struct {
		Points int64 `json:"points"`
	}{points})
}

type orderBody struct {
	OrderID     string `json:"orderId"`
	ShowID      string `json:"showId"`
	PricePoints int64  `json:"pricePoints"`
	Status      string `json:"status"`
	IsAdmitted  bool   `json:"isAdmitted"`
	Method      string `json:"method"`
	// The rest is only for a card.
	PriceVND                 int64  `json:"priceVnd,omitempty"`
	PayURL                   string `json:"payUrl,omitempty"`
	PayableUntilMilliseconds int64  `json:"payableUntilMilliseconds,omitempty"`
}

func orderBodyOf(order ticketing.Order) orderBody {
	body := orderBody{
		OrderID: order.ID, ShowID: order.ShowID, PricePoints: order.Points, Status: string(order.Status), IsAdmitted: !order.AdmittedAt.IsZero(),
		Method: string(order.Method), PriceVND: order.VND,
	}
	if order.Status == ticketing.StatusAwaitingPayment && order.Method == ticketing.MethodCard {
		body.PayURL, body.PayableUntilMilliseconds = order.PayURL, order.PayableUntil().UnixMilli()
	}
	return body
}

func (api *API) readTicketSale(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	offer, err := api.useCases.BoxOffice.Offer(request.Context(), visitor, request.PathValue("showId"))
	if err != nil {
		return err
	}
	body := struct {
		PricePoints int64      `json:"pricePoints"`
		PriceVND    int64      `json:"priceVnd,omitempty"`
		Capacity    int        `json:"capacity"`
		Remaining   int        `json:"remaining"`
		IsOpen      bool       `json:"isOpen"`
		Order       *orderBody `json:"order,omitempty"`
	}{PricePoints: offer.Sale.Points, PriceVND: offer.Sale.VND, Capacity: offer.Sale.Capacity, Remaining: offer.Sale.Remaining(), IsOpen: offer.Sale.IsOpen}
	if offer.Order != nil {
		order := orderBodyOf(*offer.Order)
		body.Order = &order
	}
	return writeJSON(response, http.StatusOK, body)
}

// orderID brings the identifier into its one spelling. The wallet compares it as
// text, so a refund in another spelling would never find its charge.
func orderID(request *http.Request) (string, error) {
	parsed, err := uuid.Parse(request.PathValue("orderId"))
	if err != nil {
		return "", ticketing.ErrOrderNotFound
	}
	return parsed.String(), nil
}

func (api *API) buyTicket(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		ShowID      string `json:"showId"`
		PricePoints int64  `json:"pricePoints"`
		PriceVND    int64  `json:"priceVnd"`
	}](request)
	if err != nil {
		return err
	}
	if body.PricePoints != 0 && body.PriceVND != 0 {
		return ticketing.ErrPriceChanged // nobody agreed to pay twice
	}
	agreed := ticketing.Price{Method: ticketing.MethodPoints, Amount: body.PricePoints}
	if body.PriceVND != 0 {
		agreed = ticketing.Price{Method: ticketing.MethodCard, Amount: body.PriceVND}
	}
	id, err := orderID(request)
	if err != nil {
		return err
	}
	order, err := api.useCases.BoxOffice.Buy(request.Context(), visitor, id, body.ShowID, agreed)
	if err == nil {
		// The ticket must not outlive the only proof of who bought it.
		api.setGuestCookie(response, api.sessionSecret(request))
	}
	return writeOrder(response, order, err, http.StatusAccepted)
}

func (api *API) readTicketOrder(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	id, err := orderID(request)
	if err != nil {
		return err
	}
	order, err := api.useCases.BoxOffice.FindOrder(request.Context(), visitor, id)
	return writeOrder(response, order, err, http.StatusOK)
}

func (api *API) returnTicket(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	id, err := orderID(request)
	if err != nil {
		return err
	}
	order, err := api.useCases.BoxOffice.Return(request.Context(), visitor, id)
	return writeOrder(response, order, err, http.StatusAccepted)
}

func writeOrder(response http.ResponseWriter, order ticketing.Order, err error, status int) error {
	if err != nil {
		return err
	}
	return writeJSON(response, status, orderBodyOf(order))
}
