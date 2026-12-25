package application

import (
	"context"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

// Cashier is one way of paying. It only asks, inside the transaction in which the
// order moved; the answer comes later, through BoxOffice.Settle or SettlePayment.
type Cashier interface {
	Charge(ctx context.Context, order ticketing.Order, timeline show.Timeline) error
	// StopCharge is for an order that was given up before it was paid.
	StopCharge(ctx context.Context, order ticketing.Order) error
	PayBack(ctx context.Context, order ticketing.Order) error
}

func cashierOf(stores Stores, order ticketing.Order) Cashier {
	if order.Method == ticketing.MethodCard {
		return cardCashier{stores.Payments}
	}
	return pointCashier{stores.Wallet}
}

type pointCashier struct{ wallet WalletCommander }

func (cashier pointCashier) Charge(ctx context.Context, order ticketing.Order, _ show.Timeline) error {
	return cashier.wallet.Command(ctx, WalletCommand{
		ID: "charge:" + order.ID, GuestID: order.GuestID, Kind: WalletCharge, Points: order.Points, ReferenceID: order.ID, ExpiresAt: order.PayableUntil(),
	})
}

// StopCharge has nothing to do: a charge carries its own end, and the wallet
// keeps to it.
func (cashier pointCashier) StopCharge(context.Context, ticketing.Order) error { return nil }

func (cashier pointCashier) PayBack(ctx context.Context, order ticketing.Order) error {
	return cashier.wallet.Command(ctx, WalletCommand{
		ID: "refund:" + order.ID, GuestID: order.GuestID, Kind: WalletRefund, Points: order.Points, ReferenceID: order.ID,
	})
}

type cardCashier struct{ payments PaymentCommander }

const showPath = "/shows/"

func (cashier cardCashier) Charge(ctx context.Context, order ticketing.Order, timeline show.Timeline) error {
	return cashier.payments.CommandPayment(ctx, PaymentCommand{
		PaymentID: order.ID, Kind: PaymentOpen, VND: order.VND, Description: timeline.Title, ReturnPath: showPath + order.ShowID, ExpiresAt: order.PayableUntil(),
	})
}

func (cashier cardCashier) StopCharge(ctx context.Context, order ticketing.Order) error {
	return cashier.payments.CommandPayment(ctx, PaymentCommand{PaymentID: order.ID, Kind: PaymentCancel})
}

func (cashier cardCashier) PayBack(ctx context.Context, order ticketing.Order) error {
	return cashier.payments.CommandPayment(ctx, PaymentCommand{PaymentID: order.ID, Kind: PaymentRefund})
}
