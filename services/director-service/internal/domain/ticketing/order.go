// Package ticketing holds the rules for selling tickets. An order is also the
// memory of a saga: its status says which step was done last, and every answer
// of the wallet leads to exactly one next step.
package ticketing

import (
	"errors"
	"time"
)

type Status string

const (
	StatusAwaitingPayment Status = "awaiting_payment"
	StatusIssued          Status = "issued"
	StatusDeclined        Status = "declined"  // not enough points
	StatusExpired         Status = "expired"   // the wallet did not answer in time
	StatusWithdrawn       Status = "withdrawn" // the show was cancelled before the wallet answered
	StatusRefunding       Status = "refunding"
	StatusRefunded        Status = "refunded"
	StatusRefundFailed    Status = "refund_failed" // the gateway cannot return the money
	StatusRepaid          Status = "repaid"        // the staff returned it by hand
)

// HoldsPlace is true for exactly the orders counted in Sale.Held.
func (status Status) HoldsPlace() bool {
	return status == StatusAwaitingPayment || status == StatusIssued
}

var (
	ErrOrderNotFound   = errors.New("the order does not exist")
	ErrAlreadyOrdered  = errors.New("this guest already has a ticket for the show")
	ErrTicketRequired  = errors.New("this show needs a ticket")
	ErrTicketTorn      = errors.New("the ticket was used to come in")
	ErrTooLateToReturn = errors.New("the show has begun")
	ErrNothingToReturn = errors.New("this order has no ticket")
	ErrNothingToRepay  = errors.New("this order does not wait to be paid back by hand")
)

type Order struct {
	ID         string
	ShowID     string
	GuestID    string
	Method     Method
	Points     int64
	VND        int64  // the price for a card, zero when points were chosen
	PayURL     string // where the card is asked for, empty until there is such a page
	Status     Status
	AdmittedAt time.Time // zero until the ticket is torn at the door
	ChangedAt  time.Time
}

func NewOrder(orderID, guestID string, sale Sale, method Method, now time.Time) Order {
	order := Order{ID: orderID, ShowID: sale.ShowID, GuestID: guestID, Method: method, Points: sale.Points, Status: StatusAwaitingPayment, ChangedAt: now}
	if method == MethodCard {
		order.VND = sale.VND
	}
	return order
}

// Step is what happened to an order, and what must happen with it in the same
// transaction.
type Step struct {
	Order       Order
	IsTaken     bool // false when the order did not have to move
	FreesPlace  bool
	PaysBack    bool
	StopsCharge bool // nobody may pay for this order any more
}

func (order Order) stay() Step { return Step{Order: order} }

func (order Order) moveTo(status Status, now time.Time) Step {
	step := Step{
		IsTaken: true, FreesPlace: order.Status.HoldsPlace() && !status.HoldsPlace(), PaysBack: status == StatusRefunding,
		StopsCharge: order.Status == StatusAwaitingPayment && (status == StatusExpired || status == StatusWithdrawn),
	}
	order.Status, order.ChangedAt = status, now
	step.Order = order
	return step
}

// PayableAt remembers the page of the gateway. The time to pay does not begin again.
func (order Order) PayableAt(payURL string) Step {
	if order.Status != StatusAwaitingPayment || order.PayURL == payURL {
		return order.stay()
	}
	order.PayURL = payURL
	return Step{Order: order, IsTaken: true}
}

// Paid may arrive after the place was given to somebody else. The price then goes
// back, which is the reason an order is kept after it has ended.
func (order Order) Paid(now time.Time) Step {
	switch order.Status {
	case StatusAwaitingPayment:
		return order.moveTo(StatusIssued, now)
	case StatusExpired, StatusWithdrawn:
		return order.moveTo(StatusRefunding, now)
	default:
		return order.stay()
	}
}

func (order Order) PaymentDeclined(now time.Time) Step {
	if order.Status != StatusAwaitingPayment {
		return order.stay()
	}
	if order.isUnpaidTooLong(now) {
		// Declined because it came too late, and not for lack of points.
		return order.moveTo(StatusExpired, now)
	}
	return order.moveTo(StatusDeclined, now)
}

// PaymentLapsed is the word of the gateway that the time was over.
func (order Order) PaymentLapsed(now time.Time) Step {
	if order.Status != StatusAwaitingPayment {
		return order.stay()
	}
	return order.moveTo(StatusExpired, now)
}

func (order Order) Refunded(now time.Time) Step {
	if order.Status != StatusRefunding {
		return order.stay()
	}
	return order.moveTo(StatusRefunded, now)
}

// RefundFailed may follow after Refunded: banks reject refunds days later.
func (order Order) RefundFailed(now time.Time) Step {
	if order.Status != StatusRefunding && order.Status != StatusRefunded {
		return order.stay()
	}
	return order.moveTo(StatusRefundFailed, now)
}

// Repay is a person who returned the money in another way.
func (order Order) Repay(now time.Time) (Step, error) {
	if order.Status != StatusRefundFailed {
		return order.stay(), ErrNothingToRepay
	}
	return order.moveTo(StatusRepaid, now), nil
}

func (order Order) Expire(now time.Time) Step {
	if order.Status != StatusAwaitingPayment || now.Before(order.ChangedAt.Add(order.Method.SilenceLimit())) {
		return order.stay()
	}
	return order.moveTo(StatusExpired, now)
}

// PayableUntil is after which nobody may take the price any more.
func (order Order) PayableUntil() time.Time {
	return order.ChangedAt.Add(order.Method.PaymentLimit())
}

func (order Order) isUnpaidTooLong(now time.Time) bool { return !now.Before(order.PayableUntil()) }

// Withdraw is for a cancelled show. Torn tickets are paid back as well.
func (order Order) Withdraw(now time.Time) Step {
	switch order.Status {
	case StatusAwaitingPayment:
		return order.moveTo(StatusWithdrawn, now)
	case StatusIssued:
		return order.moveTo(StatusRefunding, now)
	default:
		return order.stay()
	}
}

// Return is a guest who changed their mind. A torn ticket stays torn, because
// the admission it was exchanged for cannot be taken back.
func (order Order) Return(startsAt, now time.Time) (Step, error) {
	switch {
	case order.Status == StatusAwaitingPayment && order.Method == MethodCard:
		// Points answer within a second. A card would keep the place for minutes.
		return order.moveTo(StatusWithdrawn, now), nil
	case order.Status != StatusIssued:
		return order.stay(), ErrNothingToReturn
	case !order.AdmittedAt.IsZero():
		return order.stay(), ErrTicketTorn
	case !now.Before(startsAt):
		return order.stay(), ErrTooLateToReturn
	}
	return order.moveTo(StatusRefunding, now), nil
}

// AskAgain repeats a refund that was never answered. The wallet recognises it.
func (order Order) AskAgain(now time.Time) Step {
	if order.Status != StatusRefunding || now.Sub(order.ChangedAt) < order.Method.RefundPatience() {
		return order.stay()
	}
	return order.moveTo(StatusRefunding, now)
}
