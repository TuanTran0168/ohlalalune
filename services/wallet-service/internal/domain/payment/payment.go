// Package payment holds the rules for taking money through a payment gateway.
// Only the gateway knows whether money moved, so nothing here is decided by a
// clock alone: a payment is closed after the gateway stopped taking money for it.
package payment

import (
	"errors"
	"time"
)

type Status string

const (
	StatusRequested    Status = "requested" // the gateway has not heard of it yet
	StatusOpen         Status = "open"      // the payer may pay
	StatusClosing      Status = "closing"   // cancelled here, the gateway may still take the money
	StatusClosed       Status = "closed"
	StatusPaid         Status = "paid"
	StatusRefunding    Status = "refunding"
	StatusRefunded     Status = "refunded"
	StatusRefundFailed Status = "refund_failed" // somebody has to pay it back by hand
)

type CloseReason string

const (
	ClosedNot       CloseReason = ""
	ClosedTooLate   CloseReason = "too_late"
	ClosedCancelled CloseReason = "cancelled"
	ClosedRefused   CloseReason = "refused" // the gateway does not take this payment
)

var (
	ErrNotFound = errors.New("the payment does not exist")
	ErrNotPaid  = errors.New("nothing was paid that could be returned")
)

const (
	lookEvery         = 20 * time.Second
	closeAgainAfter   = 2 * time.Second
	askForRefundEvery = 10 * time.Minute

	// Banks reject refunds for up to 30 days, and the sign of it may get lost.
	// The first looks come quickly, later ones at most once a day.
	watchRefundsFor    = 35 * 24 * time.Hour
	watchRefundAtLeast = 24 * time.Hour
)

type Money struct {
	Amount   int64 // in the smallest unit of the currency
	Currency string
}

type Request struct {
	ID          string
	Price       Money
	Description string
	ReturnPath  string
	ExpiresAt   time.Time
}

type Payment struct {
	Request
	Status      Status
	CloseReason CloseReason
	CreatedAt   time.Time
	// SessionID is the page of the gateway, PayURL its address and ChargeID the
	// money that was taken there. All are empty until the gateway names them.
	SessionID string
	PayURL    string
	ChargeID  string
	// RefundedAt is when the gateway first said that the money went back.
	RefundedAt time.Time
}

// Step is what became of a payment, and whether whoever asked must hear of it.
type Step struct {
	Payment   Payment
	IsTaken   bool // false when the payment did not have to move
	Announces bool
}

func (payment Payment) stay() Step { return Step{Payment: payment} }

func (payment Payment) moveTo(status Status) Step {
	payment.Status = status
	return Step{Payment: payment, IsTaken: true, Announces: payment.IsNews()}
}

func (payment Payment) close(reason CloseReason) Step {
	payment.CloseReason = reason
	return payment.moveTo(StatusClosed)
}

// IsNews is true for the states others may know. The rest is still being asked
// from the gateway.
func (payment Payment) IsNews() bool {
	switch payment.Status {
	case StatusRequested, StatusClosing, StatusRefunding:
		return false
	default:
		return true
	}
}

func New(request Request, now time.Time) Step {
	payment := Payment{Request: request, CreatedAt: now}
	if payment.isTooLate(now) {
		return payment.close(ClosedTooLate)
	}
	return payment.moveTo(StatusRequested)
}

func (payment Payment) isTooLate(now time.Time) bool { return !now.Before(payment.ExpiresAt) }

// Cancel stops asking for money. It is not over yet when the page is open: the
// payer may be pressing the button right now.
func (payment Payment) Cancel() Step {
	switch payment.Status {
	case StatusRequested:
		return payment.close(ClosedCancelled)
	case StatusOpen:
		payment.CloseReason = ClosedCancelled
		return payment.moveTo(StatusClosing)
	default:
		return payment.stay()
	}
}

func (payment Payment) AskRefund() (Step, error) {
	switch payment.Status {
	case StatusPaid:
		return payment.moveTo(StatusRefunding), nil
	case StatusRefunding, StatusRefunded, StatusRefundFailed:
		return payment.stay(), nil
	default:
		return payment.stay(), ErrNotPaid
	}
}

// Session is the page on which the gateway takes the money.
type Session struct {
	ID     string
	PayURL string
}

func (payment Payment) Opened(session Session) Step {
	switch payment.Status {
	case StatusRequested:
		payment.SessionID, payment.PayURL = session.ID, session.PayURL
		return payment.moveTo(StatusOpen)
	case StatusClosed:
		if payment.SessionID != "" {
			return payment.stay()
		}
		// Cancelled while the gateway was opening the page. Nobody was told its
		// address, but it has to be closed all the same.
		payment.SessionID = session.ID
		return payment.moveTo(StatusClosing)
	default:
		return payment.stay()
	}
}

func (payment Payment) Refused() Step {
	if payment.Status != StatusRequested {
		return payment.stay()
	}
	return payment.close(ClosedRefused)
}

// Lapse ends a payment the gateway never opened. A page whose address got lost
// on the way may exist, but nobody can find it, and it ends by itself.
func (payment Payment) Lapse() Step {
	if payment.Status != StatusRequested {
		return payment.stay()
	}
	return payment.close(ClosedTooLate)
}

type SessionStatus string

const (
	SessionOpen    SessionStatus = "open"
	SessionPaid    SessionStatus = "paid"
	SessionExpired SessionStatus = "expired"
)

// Observation is what the gateway says about a session when it is asked.
type Observation struct {
	Session   SessionStatus
	PaymentID string
	ChargeID  string // only when it is paid
	Price     Money
}

// Observe believes the gateway, also when it contradicts what was known here:
// money that arrived has arrived.
func (payment Payment) Observe(seen Observation) Step {
	isUnpaid := payment.Status == StatusRequested || payment.Status == StatusOpen || payment.Status == StatusClosing || payment.Status == StatusClosed
	switch {
	case seen.Session == SessionPaid && isUnpaid:
		payment.ChargeID, payment.CloseReason = seen.ChargeID, ClosedNot
		return payment.moveTo(StatusPaid)
	case seen.Session == SessionExpired && payment.Status == StatusOpen:
		return payment.close(ClosedTooLate)
	case seen.Session == SessionExpired && payment.Status == StatusClosing:
		return payment.moveTo(StatusClosed)
	default:
		return payment.stay()
	}
}

type RefundStatus string

const (
	RefundPending   RefundStatus = "pending"
	RefundSucceeded RefundStatus = "succeeded"
	RefundFailed    RefundStatus = "failed"
)

// RefundAnswered may take back what it said: a bank can reject a refund days
// after the gateway reported it as done.
func (payment Payment) RefundAnswered(answer RefundStatus, now time.Time) Step {
	switch {
	case answer == RefundSucceeded && payment.Status == StatusRefunding:
		payment.RefundedAt = now
		return payment.moveTo(StatusRefunded)
	case answer == RefundFailed && (payment.Status == StatusRefunding || payment.Status == StatusRefunded):
		return payment.moveTo(StatusRefundFailed)
	default:
		return payment.stay()
	}
}

// Errand is the next thing to do at the gateway.
type Errand string

const (
	ErrandNone   Errand = "none"
	ErrandOpen   Errand = "open"
	ErrandLapse  Errand = "lapse"
	ErrandLook   Errand = "look"
	ErrandClose  Errand = "close"
	ErrandRefund Errand = "refund"
)

func (payment Payment) Errand(now time.Time) Errand {
	switch payment.Status {
	case StatusRequested:
		if payment.isTooLate(now) {
			return ErrandLapse
		}
		return ErrandOpen
	case StatusOpen:
		if payment.isTooLate(now) {
			return ErrandClose
		}
		return ErrandLook
	case StatusClosing:
		return ErrandClose
	case StatusRefunding, StatusRefunded, StatusRefundFailed:
		return ErrandRefund
	case StatusClosed:
		if payment.SessionID != "" {
			return ErrandLook
		}
	case StatusPaid:
	}
	return ErrandNone
}

// AskAgainAt is when to go back to the gateway after an errand although it gave
// no sign. Zero means that only a sign of the gateway is a reason to ask.
func (payment Payment) AskAgainAt(now time.Time) time.Time {
	switch payment.Status {
	case StatusRequested:
		return now
	case StatusOpen:
		soon := now.Add(lookEvery)
		if payment.ExpiresAt.After(now) && payment.ExpiresAt.Before(soon) {
			return payment.ExpiresAt
		}
		return soon
	case StatusClosing:
		return now.Add(closeAgainAfter)
	case StatusRefunding:
		return now.Add(askForRefundEvery)
	case StatusRefunded:
		age := now.Sub(payment.RefundedAt)
		if age > watchRefundsFor {
			return time.Time{}
		}
		return now.Add(min(max(age, lookEvery), watchRefundAtLeast))
	default:
		return time.Time{}
	}
}
