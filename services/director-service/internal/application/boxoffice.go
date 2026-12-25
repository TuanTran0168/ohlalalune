package application

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

var (
	limitTicketOrders  = RateLimit{Action: "ticket-order", Count: 10, Per: time.Minute}
	limitTicketReturns = RateLimit{Action: "ticket-return", Count: 10, Per: time.Minute}
)

// BoxOffice sells tickets. Places live here and points or money somewhere else,
// so a purchase is a saga with this side in charge: a place is held and a charge
// is sent, and the answer decides how the order ends. How a guest pays is the
// business of a Cashier.
type BoxOffice struct {
	Work    UnitOfWork
	Shows   ShowReader
	Sales   SaleReader
	Limiter RateLimiter
	Clock   Clock
	// AcceptsCards is off where no payment gateway is connected.
	AcceptsCards bool
}

type TicketOffer struct {
	Sale  ticketing.Sale
	Order *ticketing.Order // the newest order of the guest
}

func (office BoxOffice) Offer(ctx context.Context, visitor guest.Guest, showID string) (TicketOffer, error) {
	sale, err := office.Sales.FindSale(ctx, showID)
	if err != nil {
		return TicketOffer{}, err
	}
	if !office.AcceptsCards {
		sale.VND = 0
	}
	order, exists, err := office.Work.Direct().Tickets.FindCurrentOrder(ctx, showID, visitor.ID)
	if err != nil || !exists {
		return TicketOffer{Sale: sale}, err
	}
	return TicketOffer{Sale: sale, Order: &order}, nil
}

func (office BoxOffice) FindOrder(ctx context.Context, visitor guest.Guest, orderID string) (ticketing.Order, error) {
	order, err := office.Work.Direct().Tickets.FindOrder(ctx, orderID)
	if err == nil && order.GuestID != visitor.ID {
		return ticketing.Order{}, ticketing.ErrOrderNotFound
	}
	return order, err
}

// Buy may be called again with the same order: the guest's browser chooses the
// identifier, so a request that was sent twice still buys one ticket.
func (office BoxOffice) Buy(ctx context.Context, visitor guest.Guest, orderID, showID string, agreed ticketing.Price) (ticketing.Order, error) {
	if !office.Limiter.Allow(ctx, limitTicketOrders, visitor.ID) {
		return ticketing.Order{}, ErrRateLimited
	}
	existing, err := office.FindOrder(ctx, visitor, orderID)
	if err == nil && existing.ShowID == showID {
		return existing, nil
	}
	if err != nil && !errors.Is(err, ticketing.ErrOrderNotFound) {
		return ticketing.Order{}, err
	}
	if agreed.Method == ticketing.MethodCard && !office.AcceptsCards {
		return ticketing.Order{}, ticketing.ErrCardNotAccepted
	}
	timeline, err := office.Shows.Find(ctx, showID)
	if err != nil {
		return ticketing.Order{}, err
	}
	now := office.Clock.Now()
	// Nobody may pay for an evening that has ended by the time the money arrives.
	if timeline.IsOver(now.Add(agreed.Method.SilenceLimit())) {
		return ticketing.Order{}, ErrShowOver
	}
	sale, err := office.Sales.FindSale(ctx, showID)
	if err != nil {
		return ticketing.Order{}, err
	}
	// When the house is full, most people are turned away here, without queueing
	// for the one row that counts the places.
	if err := sale.Offer(agreed); err != nil {
		return ticketing.Order{}, err
	}
	order := ticketing.NewOrder(orderID, visitor.ID, sale, agreed.Method, now)
	err = office.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		// The order comes before the place, like everywhere else: two
		// transactions that lock in different orders would wait for each other.
		if err := stores.Tickets.InsertOrder(ctx, order); err != nil {
			return err
		}
		if err := cashierOf(stores, order).Charge(ctx, order, timeline); err != nil {
			return err
		}
		return stores.Tickets.HoldPlace(ctx, showID, agreed)
	})
	return order, err
}

func (office BoxOffice) Return(ctx context.Context, visitor guest.Guest, orderID string) (ticketing.Order, error) {
	if !office.Limiter.Allow(ctx, limitTicketReturns, visitor.ID) {
		return ticketing.Order{}, ErrRateLimited
	}
	order, err := office.FindOrder(ctx, visitor, orderID)
	if err != nil {
		return ticketing.Order{}, err
	}
	timeline, err := office.Shows.Find(ctx, order.ShowID)
	if err != nil {
		return ticketing.Order{}, err
	}
	next := func(order ticketing.Order) (ticketing.Step, error) {
		return order.Return(timeline.StartsAt, office.Clock.Now())
	}
	return office.move(ctx, orderID, next, giveUpSeat)
}

// giveUpSeat takes back what came with a ticket: the chair and the song request.
func giveUpSeat(ctx context.Context, stores Stores, order ticketing.Order) error {
	if err := stores.SongRequests.Withdraw(ctx, order.ShowID, order.GuestID); err != nil {
		return err
	}
	tableID, err := stores.Tables.SeatedAt(ctx, order.ShowID, order.GuestID)
	if err != nil || tableID == "" {
		return err
	}
	return removeSeat(ctx, stores, tableID, order.GuestID)
}

// Settle brings an order forward with an answer of the wallet. Answers may come
// late or more than once.
func (office BoxOffice) Settle(ctx context.Context, answer WalletAnswer) error {
	if err := office.Work.Direct().Points.SaveBalance(ctx, answer.GuestID, answer.Balance, answer.Revision); err != nil {
		return err
	}
	now := office.Clock.Now()
	var next func(ticketing.Order) ticketing.Step
	switch {
	case answer.Kind == WalletCharge && answer.IsApplied:
		next = func(order ticketing.Order) ticketing.Step { return order.Paid(now) }
	case answer.Kind == WalletCharge:
		next = func(order ticketing.Order) ticketing.Step { return order.PaymentDeclined(now) }
	case answer.Kind == WalletRefund && answer.IsApplied:
		next = func(order ticketing.Order) ticketing.Step { return order.Refunded(now) }
	default:
		// A gift moves no order. A refund the wallet refuses stays open, where
		// the staff can see it.
		return nil
	}
	return office.settle(ctx, answer.ReferenceID, next)
}

// SettlePayment does the same with news about money from a card.
func (office BoxOffice) SettlePayment(ctx context.Context, answer PaymentAnswer) error {
	now := office.Clock.Now()
	var next func(ticketing.Order) ticketing.Step
	switch answer.Status {
	case PaymentIsOpen:
		next = func(order ticketing.Order) ticketing.Step { return order.PayableAt(answer.PayURL) }
	case PaymentIsPaid:
		next = func(order ticketing.Order) ticketing.Step { return order.Paid(now) }
	case PaymentIsClosed:
		next = func(order ticketing.Order) ticketing.Step {
			if answer.IsTooLate {
				return order.PaymentLapsed(now)
			}
			return order.PaymentDeclined(now)
		}
	case PaymentIsRefunded:
		next = func(order ticketing.Order) ticketing.Step { return order.Refunded(now) }
	case PaymentRefundFailed:
		next = func(order ticketing.Order) ticketing.Step { return order.RefundFailed(now) }
	default:
		return nil
	}
	return office.settle(ctx, answer.PaymentID, next)
}

func (office BoxOffice) settle(ctx context.Context, orderID string, next func(ticketing.Order) ticketing.Step) error {
	_, err := office.take(ctx, orderID, next)
	if errors.Is(err, ticketing.ErrOrderNotFound) {
		return nil // the guest was forgotten, and the order with them
	}
	return err
}

func (office BoxOffice) take(ctx context.Context, orderID string, next func(ticketing.Order) ticketing.Step, alsoDo ...orderAddition) (ticketing.Order, error) {
	return office.move(ctx, orderID, func(order ticketing.Order) (ticketing.Step, error) { return next(order), nil }, alsoDo...)
}

// orderAddition is more work for the transaction in which an order moved.
type orderAddition func(ctx context.Context, stores Stores, order ticketing.Order) error

// move is the only way an order changes. The step, the place it frees and the
// refund it asks for are one transaction.
func (office BoxOffice) move(ctx context.Context, orderID string, next func(ticketing.Order) (ticketing.Step, error), alsoDo ...orderAddition) (moved ticketing.Order, err error) {
	err = office.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		order, err := stores.Tickets.LockOrder(ctx, orderID)
		if err != nil {
			return err
		}
		step, err := next(order)
		if err != nil {
			return err
		}
		moved = step.Order
		if !step.IsTaken {
			return nil
		}
		if err := stores.Tickets.SaveOrder(ctx, step.Order); err != nil {
			return err
		}
		if err := tellOfTicket(ctx, stores, order, step.Order); err != nil {
			return err
		}
		if step.PaysBack {
			if err := cashierOf(stores, order).PayBack(ctx, step.Order); err != nil {
				return err
			}
		}
		if step.StopsCharge {
			if err := cashierOf(stores, order).StopCharge(ctx, step.Order); err != nil {
				return err
			}
		}
		for _, add := range alsoDo {
			if err := add(ctx, stores, step.Order); err != nil {
				return err
			}
		}
		// Last, because everybody who buys waits for this row.
		if step.FreesPlace {
			return stores.Tickets.FreePlace(ctx, step.Order.ShowID)
		}
		return nil
	})
	return moved, err
}

const (
	sweepEvery = 5 * time.Second
	sweepBatch = 200
	sweepLimit = time.Minute
)

// Sweeper finishes the orders nobody answers: those the wallet is silent about
// and those of cancelled shows. It only looks at what is stored, so it carries
// on after any crash, and several instances may run it at once.
type Sweeper struct {
	Office BoxOffice
	Logger *slog.Logger
}

func (sweeper Sweeper) Run(ctx context.Context) error {
	ticker := time.NewTicker(sweepEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
			// A cancelled show may have thousands of tickets to pay back.
			for isMore := true; isMore && ctx.Err() == nil; {
				var err error
				if isMore, err = sweeper.Sweep(ctx); err != nil && ctx.Err() == nil {
					sweeper.Logger.Warn("some ticket orders wait for the next round", "error", err)
				}
			}
		}
	}
}

// Sweep does one batch and reports whether there may be another one.
func (sweeper Sweeper) Sweep(ctx context.Context) (isMore bool, err error) {
	ctx, cancel := context.WithTimeout(ctx, sweepLimit)
	defer cancel()
	tickets, now := sweeper.Office.Work.Direct().Tickets, sweeper.Office.Clock.Now()
	type work struct {
		orderIDs []string
		next     func(ticketing.Order, time.Time) ticketing.Step
		alsoDo   []orderAddition
	}
	cancelled, cancelledErr := tickets.ListOfCancelledShows(ctx, sweepBatch)
	works, problems := []work{{cancelled, ticketing.Order.Withdraw, []orderAddition{tellOfCancellation}}}, []error{cancelledErr}
	for _, method := range ticketing.EveryMethod {
		unpaid, unpaidErr := tickets.ListUnpaid(ctx, method, now.Add(-method.SilenceLimit()), sweepBatch)
		unanswered, unansweredErr := tickets.ListUnansweredRefunds(ctx, method, now.Add(-method.RefundPatience()), sweepBatch)
		works = append(works, work{unpaid, ticketing.Order.Expire, nil}, work{unanswered, ticketing.Order.AskAgain, nil})
		problems = append(problems, unpaidErr, unansweredErr)
	}
	for _, work := range works {
		// One short transaction each. The row that counts the places of a show is
		// needed by everybody who buys, so it must never be held for a whole batch.
		isMore = isMore || len(work.orderIDs) == sweepBatch
		for _, orderID := range work.orderIDs {
			_, err := sweeper.Office.take(ctx, orderID, func(order ticketing.Order) ticketing.Step { return work.next(order, now) }, work.alsoDo...)
			problems = append(problems, err)
		}
	}
	err = errors.Join(problems...)
	return isMore && err == nil, err
}
