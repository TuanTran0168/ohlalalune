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
)

// HoldsPlace is true for exactly the orders counted in Sale.Held.
func (status Status) HoldsPlace() bool {
	return status == StatusAwaitingPayment || status == StatusIssued
}

const (
	// PaymentLimit is how long a place is kept for an order nobody paid yet.
	PaymentLimit = 2 * time.Minute
	// RefundPatience is how long a refund may stay unanswered before it is asked for again.
	RefundPatience = 5 * time.Minute
)

var (
	ErrOrderNotFound   = errors.New("the order does not exist")
	ErrAlreadyOrdered  = errors.New("this guest already has a ticket for the show")
	ErrTicketRequired  = errors.New("this show needs a ticket")
	ErrTicketTorn      = errors.New("the ticket was used to come in")
	ErrTooLateToReturn = errors.New("the show has begun")
	ErrNothingToReturn = errors.New("this order has no ticket")
)

type Order struct {
	ID         string
	ShowID     string
	GuestID    string
	Points     int64
	Status     Status
	AdmittedAt time.Time // zero until the ticket is torn at the door
	ChangedAt  time.Time
}

func NewOrder(orderID, guestID string, sale Sale, now time.Time) Order {
	return Order{ID: orderID, ShowID: sale.ShowID, GuestID: guestID, Points: sale.Points, Status: StatusAwaitingPayment, ChangedAt: now}
}

// Step is what happened to an order, and what must happen with it in the same
// transaction.
type Step struct {
	Order         Order
	IsTaken       bool // false when the order did not have to move
	FreesPlace    bool
	RefundsPoints bool
}

func (order Order) stay() Step { return Step{Order: order} }

func (order Order) moveTo(status Status, now time.Time) Step {
	freesPlace := order.Status.HoldsPlace() && !status.HoldsPlace()
	order.Status, order.ChangedAt = status, now
	return Step{Order: order, IsTaken: true, FreesPlace: freesPlace, RefundsPoints: status == StatusRefunding}
}

// Paid may arrive after the place was given to somebody else. The points then go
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

func (order Order) Refunded(now time.Time) Step {
	if order.Status != StatusRefunding {
		return order.stay()
	}
	return order.moveTo(StatusRefunded, now)
}

func (order Order) Expire(now time.Time) Step {
	if order.Status != StatusAwaitingPayment || !order.isUnpaidTooLong(now) {
		return order.stay()
	}
	return order.moveTo(StatusExpired, now)
}

// PayableUntil is after which the wallet must not take the points any more.
func (order Order) PayableUntil() time.Time { return order.ChangedAt.Add(PaymentLimit) }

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
	if order.Status != StatusRefunding || now.Sub(order.ChangedAt) < RefundPatience {
		return order.stay()
	}
	return order.moveTo(StatusRefunding, now)
}
