package ticketing

import (
	"errors"
	"time"
)

// Method is how a guest pays. The steps of an order are the same for all of
// them; only the time they take is not.
type Method string

const (
	MethodPoints Method = "points"
	MethodCard   Method = "card"
)

var EveryMethod = []Method{MethodPoints, MethodCard}

var ErrCardNotAccepted = errors.New("this ticket cannot be paid with a card")

// Price is what the guest agreed to: points, or Vietnamese dong for a card.
type Price struct {
	Method Method
	Amount int64
}

// patience is how long an order waits for each kind of answer.
type patience struct {
	payment time.Duration
	// answer is how long after that the word of the gateway may still be on its
	// way. It has to stop taking the money before anybody can say it was not paid.
	answer time.Duration
	refund time.Duration
}

var patienceWith = map[Method]patience{
	MethodPoints: {payment: 2 * time.Minute, refund: 5 * time.Minute},
	// A person has to find the card first, and banks take their time.
	MethodCard: {payment: 10 * time.Minute, answer: 2 * time.Minute, refund: time.Hour},
}

// PaymentLimit is how long a place is kept for an order nobody paid yet.
func (method Method) PaymentLimit() time.Duration { return patienceWith[method].payment }

// SilenceLimit is after which an order without any answer is given up.
func (method Method) SilenceLimit() time.Duration {
	return patienceWith[method].payment + patienceWith[method].answer
}

// RefundPatience is how long a refund may stay unanswered before it is asked for again.
func (method Method) RefundPatience() time.Duration { return patienceWith[method].refund }
