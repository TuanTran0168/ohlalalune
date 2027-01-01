package ticketing

import (
	"errors"
	"maps"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	MaximumPoints   = 10_000
	MaximumCapacity = 100_000
)

var (
	ErrNoSale           = errors.New("this show does not sell tickets")
	ErrSaleClosed       = errors.New("tickets are not on sale")
	ErrSoldOut          = errors.New("there are no tickets left")
	ErrPriceChanged     = errors.New("the price is not what the guest agreed to")
	ErrInvalidSale      = errors.New("the price or the number of tickets is out of range")
	ErrCapacityTooSmall = errors.New("more tickets than that are already taken")
	ErrLoopIsFree       = errors.New("an always-open room does not sell tickets")
	ErrSaleTooLate      = errors.New("a sale has to begin well before the doors open")
	ErrLinkedIsFree     = errors.New("a show with songs from YouTube, SoundCloud or Vimeo must not sell tickets")
)

type Sale struct {
	ShowID   string
	Points   int64
	Capacity int
	Held     int
	IsOpen   bool
}

func (sale Sale) Remaining() int { return max(0, sale.Capacity-sale.Held) }

func (sale Sale) Check() error {
	if sale.Points < 1 || sale.Points > MaximumPoints || sale.Capacity < 1 || sale.Capacity > MaximumCapacity {
		return ErrInvalidSale
	}
	return nil
}

// Offer answers a guest who wants to buy for the price they were shown. It is a
// first, cheap answer; the last word has the row that counts the places.
func (sale Sale) Offer(agreedPoints int64) error {
	switch {
	case !sale.IsOpen:
		return ErrSaleClosed
	case sale.Points != agreedPoints:
		return ErrPriceChanged
	case sale.Remaining() == 0:
		return ErrSoldOut
	}
	return nil
}

// saleNotice leaves time for every instance to hear that the show is not free
// any more, before the first guest could walk in without a ticket.
const saleNotice = time.Minute

// CheckBeginning is for a show that was free so far. Whoever is inside already
// has an admission that cannot be taken back.
func CheckBeginning(timeline show.Timeline, now time.Time) error {
	if !now.Before(timeline.DoorsOpenAt.Add(-saleNotice)) {
		return ErrSaleTooLate
	}
	return nil
}

// CheckSellable refuses shows with songs in the player of somebody else: their
// rules do not allow putting anything a guest must do or pay in front of it.
func CheckSellable(timeline show.Timeline, requestable []show.Performance) error {
	if timeline.Mode == show.ModeLoop {
		return ErrLoopIsFree
	}
	all := slices.Concat(slices.Collect(maps.Values(timeline.Performances)), requestable)
	if slices.ContainsFunc(all, func(performance show.Performance) bool { return performance.Source.Kind.IsPlayerOfOthers() }) {
		return ErrLinkedIsFree
	}
	return nil
}
