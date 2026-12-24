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

// PaymentLimit is how long a place is kept for an order nobody paid yet.
func (method Method) PaymentLimit() time.Duration {
	if method == MethodCard {
		return 10 * time.Minute // a person has to find the card first
	}
	return 2 * time.Minute
}

// answerDelay is how long after the limit the answer may still be on its way. The
// gateway has to stop taking the money before anybody can say it was not paid.
func (method Method) answerDelay() time.Duration {
	if method == MethodCard {
		return 2 * time.Minute
	}
	return 0
}

// SilenceLimit is after which an order without any answer is given up.
func (method Method) SilenceLimit() time.Duration {
	return method.PaymentLimit() + method.answerDelay()
}

// RefundPatience is how long a refund may stay unanswered before it is asked for again.
func (method Method) RefundPatience() time.Duration {
	if method == MethodCard {
		return time.Hour
	}
	return 5 * time.Minute
}
