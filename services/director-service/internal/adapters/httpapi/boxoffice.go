package httpapi

import (
	"net/http"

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
}

func orderBodyOf(order ticketing.Order) orderBody {
	return orderBody{order.ID, order.ShowID, order.Points, string(order.Status), !order.AdmittedAt.IsZero()}
}

func (api *API) readTicketSale(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	offer, err := api.useCases.BoxOffice.Offer(request.Context(), visitor, request.PathValue("showId"))
	if err != nil {
		return err
	}
	body := struct {
		PricePoints int64      `json:"pricePoints"`
		Capacity    int        `json:"capacity"`
		Remaining   int        `json:"remaining"`
		IsOpen      bool       `json:"isOpen"`
		Order       *orderBody `json:"order,omitempty"`
	}{PricePoints: offer.Sale.Points, Capacity: offer.Sale.Capacity, Remaining: offer.Sale.Remaining(), IsOpen: offer.Sale.IsOpen}
	if offer.Order != nil {
		order := orderBodyOf(*offer.Order)
		body.Order = &order
	}
	return writeJSON(response, http.StatusOK, body)
}

func (api *API) buyTicket(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	body, err := readJSON[struct {
		ShowID      string `json:"showId"`
		PricePoints int64  `json:"pricePoints"`
	}](request)
	if err != nil {
		return err
	}
	order, err := api.useCases.BoxOffice.Buy(request.Context(), visitor, request.PathValue("orderId"), body.ShowID, body.PricePoints)
	return writeOrder(response, order, err, http.StatusAccepted)
}

func (api *API) readTicketOrder(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	order, err := api.useCases.BoxOffice.FindOrder(request.Context(), visitor, request.PathValue("orderId"))
	return writeOrder(response, order, err, http.StatusOK)
}

func (api *API) returnTicket(response http.ResponseWriter, request *http.Request, visitor guest.Guest) error {
	order, err := api.useCases.BoxOffice.Return(request.Context(), visitor, request.PathValue("orderId"))
	return writeOrder(response, order, err, http.StatusAccepted)
}

func writeOrder(response http.ResponseWriter, order ticketing.Order, err error, status int) error {
	if err != nil {
		return err
	}
	return writeJSON(response, status, orderBodyOf(order))
}
