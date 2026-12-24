package ticketing

import (
	"errors"
	"math/rand/v2"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

var now = time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC)

func points(amount int64) Price { return Price{MethodPoints, amount} }

func order(status Status) Order {
	return Order{ID: "order", Method: MethodPoints, Points: 50, Status: status, ChangedAt: now.Add(-time.Hour)}
}

func TestADeclinedPaymentSaysWhy(t *testing.T) {
	waiting := order(StatusAwaitingPayment)
	if got := waiting.PaymentDeclined(waiting.PayableUntil().Add(-time.Second)).Order.Status; got != StatusDeclined {
		t.Errorf("in time: %s", got)
	}
	if got := waiting.PaymentDeclined(waiting.PayableUntil()).Order.Status; got != StatusExpired {
		t.Errorf("too late: %s", got)
	}
}

func TestAFreeShowSellsOnlyBeforeAnybodyIsInside(t *testing.T) {
	timeline := show.Timeline{DoorsOpenAt: now}
	if err := CheckBeginning(timeline, now.Add(-saleNotice-time.Second)); err != nil {
		t.Error(err)
	}
	if err := CheckBeginning(timeline, now.Add(-saleNotice)); !errors.Is(err, ErrSaleTooLate) {
		t.Errorf("just before the doors open: %v", err)
	}
}

func TestEveryAnswerLeadsToOneStep(t *testing.T) {
	type expected struct {
		status  Status
		frees   bool
		refunds bool
	}
	everyStatus := []Status{StatusAwaitingPayment, StatusIssued, StatusDeclined, StatusExpired, StatusWithdrawn, StatusRefunding, StatusRefunded, StatusRefundFailed, StatusRepaid}
	for name, testCase := range map[string]struct {
		act   func(Order) Step
		moves map[Status]expected // the statuses not named here must not move
	}{
		"paid": {func(order Order) Step { return order.Paid(now) }, map[Status]expected{
			StatusAwaitingPayment: {status: StatusIssued},
			StatusExpired:         {status: StatusRefunding, refunds: true},
			StatusWithdrawn:       {status: StatusRefunding, refunds: true},
		}},
		"declined": {func(order Order) Step { return order.PaymentDeclined(now) }, map[Status]expected{
			StatusAwaitingPayment: {status: StatusExpired, frees: true}, // an hour later
		}},
		"refunded": {func(order Order) Step { return order.Refunded(now) }, map[Status]expected{
			StatusRefunding: {status: StatusRefunded},
		}},
		"lapsed": {func(order Order) Step { return order.PaymentLapsed(now) }, map[Status]expected{
			StatusAwaitingPayment: {status: StatusExpired, frees: true},
		}},
		"refund failed": {func(order Order) Step { return order.RefundFailed(now) }, map[Status]expected{
			StatusRefunding: {status: StatusRefundFailed},
			StatusRefunded:  {status: StatusRefundFailed},
		}},
		"repaid": {func(order Order) Step { step, _ := order.Repay(now); return step }, map[Status]expected{
			StatusRefundFailed: {status: StatusRepaid},
		}},
		"expire": {func(order Order) Step { return order.Expire(now) }, map[Status]expected{
			StatusAwaitingPayment: {status: StatusExpired, frees: true},
		}},
		"withdraw": {func(order Order) Step { return order.Withdraw(now) }, map[Status]expected{
			StatusAwaitingPayment: {status: StatusWithdrawn, frees: true},
			StatusIssued:          {status: StatusRefunding, frees: true, refunds: true},
		}},
		"ask again": {func(order Order) Step { return order.AskAgain(now) }, map[Status]expected{
			StatusRefunding: {status: StatusRefunding, refunds: true},
		}},
	} {
		t.Run(name, func(t *testing.T) {
			for _, status := range everyStatus {
				step := testCase.act(order(status))
				want, moves := testCase.moves[status]
				if !moves {
					want = expected{status: status}
				}
				if got := (expected{step.Order.Status, step.FreesPlace, step.PaysBack}); got != want || step.IsTaken != moves {
					t.Errorf("from %s: %+v, wanted %+v", status, got, want)
				}
			}
		})
	}
}

func TestNothingHappensTooEarly(t *testing.T) {
	fresh := order(StatusAwaitingPayment)
	fresh.ChangedAt = now.Add(-MethodPoints.PaymentLimit() + time.Second)
	if fresh.Expire(now).IsTaken {
		t.Error("the wallet still has time to answer")
	}
	fresh.Status = StatusRefunding
	if fresh.AskAgain(now).IsTaken {
		t.Error("the refund was only just asked for")
	}
}

func TestReturn(t *testing.T) {
	startsAt := now.Add(time.Minute)
	torn := order(StatusIssued)
	torn.AdmittedAt = now
	for name, testCase := range map[string]struct {
		order Order
		now   time.Time
		want  error
	}{
		"before the show": {order(StatusIssued), now, nil},
		"torn":            {torn, now, ErrTicketTorn},
		"too late":        {order(StatusIssued), startsAt, ErrTooLateToReturn},
		"not paid yet":    {order(StatusAwaitingPayment), now, ErrNothingToReturn},
		"already back":    {order(StatusRefunded), now, ErrNothingToReturn},
	} {
		step, err := testCase.order.Return(startsAt, testCase.now)
		if !errors.Is(err, testCase.want) || step.IsTaken != (err == nil) {
			t.Errorf("%s: %v, %+v", name, err, step)
		}
	}
}

// However late, often and mixed up the wallet answers, no points are lost and
// no place is counted wrongly.
func TestPointsAndPlacesAddUpInAnyOrder(t *testing.T) {
	random := rand.New(rand.NewPCG(3, 4))
	for round := range 4000 {
		method := EveryMethod[round%len(EveryMethod)]
		current, clock := NewOrder("order", "guest", Sale{ShowID: "show", Points: 50, VND: 120_000}, method, now), now
		held, hasCharged, hasRefunded := 1, false, false
		isAffordable, refundsAsked := random.IntN(4) > 0, 0
		take := func(step Step) {
			current = step.Order
			if step.FreesPlace {
				held--
			}
			if step.PaysBack {
				refundsAsked++
			}
		}
		answerCharge := func() {
			if isAffordable {
				hasCharged = true
				take(current.Paid(clock))
			} else {
				take(current.PaymentDeclined(clock))
			}
		}
		answerRefund := func() {
			if refundsAsked > 0 {
				hasRefunded = true
				take(current.Refunded(clock))
			}
		}
		for range 12 {
			clock = clock.Add(time.Duration(random.IntN(180)) * time.Second)
			switch random.IntN(6) {
			case 0:
				answerCharge()
			case 1:
				answerRefund()
			case 2:
				take(current.Expire(clock))
			case 3:
				take(current.Withdraw(clock))
			case 4:
				if step, err := current.Return(now.Add(time.Hour), clock); err == nil {
					take(step)
				}
			case 5:
				take(current.AskAgain(clock))
			}
		}
		// In the end every message arrives.
		answerCharge()
		answerRefund()
		hasTicket, hasPaid := current.Status == StatusIssued, hasCharged && !hasRefunded
		if hasTicket != hasPaid || (held == 1) != hasTicket {
			t.Fatalf("round %d: %s, paid %v, held %d", round, current.Status, hasPaid, held)
		}
	}
}

func TestSale(t *testing.T) {
	sale := Sale{Points: 50, Capacity: 20, Held: 19, IsOpen: true}
	if err := errors.Join(sale.Check(), sale.Offer(points(50))); err != nil {
		t.Error(err)
	}
	if err := sale.Offer(points(40)); !errors.Is(err, ErrPriceChanged) {
		t.Errorf("another price: %v", err)
	}
	if err := sale.Offer(Price{MethodCard, 0}); !errors.Is(err, ErrCardNotAccepted) {
		t.Errorf("no card price: %v", err)
	}
	sale.VND = 120_000
	if err := sale.Offer(Price{MethodCard, 120_000}); err != nil {
		t.Errorf("by card: %v", err)
	}
	if err := sale.Offer(Price{MethodCard, 50}); !errors.Is(err, ErrPriceChanged) {
		t.Errorf("points are not dong: %v", err)
	}
	sale.Held = 20
	if err := sale.Offer(points(50)); !errors.Is(err, ErrSoldOut) {
		t.Errorf("full: %v", err)
	}
	sale.IsOpen = false
	if err := sale.Offer(points(50)); !errors.Is(err, ErrSaleClosed) {
		t.Errorf("closed: %v", err)
	}
	for _, wrong := range []Sale{{Points: 0, Capacity: 1}, {Points: 1, Capacity: 0}, {Points: MaximumPoints + 1, Capacity: 1}, {Points: 1, Capacity: MaximumCapacity + 1}, {Points: 1, VND: MinimumVND - 1, Capacity: 1}, {Points: 1, VND: MaximumVND + 1, Capacity: 1}} {
		if !errors.Is(wrong.Check(), ErrInvalidSale) {
			t.Errorf("%+v was accepted", wrong)
		}
	}
}

func TestOnlyOwnMusicIsSold(t *testing.T) {
	synthesized := show.Performance{Source: show.Source{Kind: show.SourceSynthesized}}
	video := show.Performance{Source: show.Source{Kind: show.SourceYouTube}}
	evening := show.Timeline{Mode: show.ModeOnce, Performances: map[string]show.Performance{"a": synthesized}}
	if err := CheckSellable(evening, []show.Performance{synthesized}); err != nil {
		t.Error(err)
	}
	if err := CheckSellable(evening, []show.Performance{video}); !errors.Is(err, ErrYouTubeIsFree) {
		t.Errorf("a video that can be asked for: %v", err)
	}
	evening.Performances["b"] = video
	if err := CheckSellable(evening, nil); !errors.Is(err, ErrYouTubeIsFree) {
		t.Errorf("a video in the programme: %v", err)
	}
	if err := CheckSellable(show.Timeline{Mode: show.ModeLoop}, nil); !errors.Is(err, ErrLoopIsFree) {
		t.Errorf("an open room: %v", err)
	}
}

func TestACardTakesItsTime(t *testing.T) {
	waiting := NewOrder("order", "guest", Sale{Points: 50, VND: 120_000}, MethodCard, now)
	if waiting.VND != 120_000 || !waiting.PayableUntil().Equal(now.Add(10*time.Minute)) {
		t.Fatalf("%+v", waiting)
	}
	page := waiting.PayableAt("https://pay.example")
	if !page.IsTaken || !page.Order.PayableUntil().Equal(waiting.PayableUntil()) || page.Order.PayableAt("https://pay.example").IsTaken {
		t.Errorf("the page: %+v", page)
	}
	if waiting.Expire(waiting.PayableUntil()).IsTaken {
		t.Error("the gateway must have the time to say that it was paid")
	}
	if step := waiting.Expire(now.Add(MethodCard.SilenceLimit())); !step.StopsCharge || !step.FreesPlace {
		t.Errorf("nobody answered: %+v", step)
	}
	step, err := waiting.Return(now.Add(time.Hour), now)
	if err != nil || step.Order.Status != StatusWithdrawn || !step.StopsCharge || !step.FreesPlace {
		t.Errorf("changed their mind: %+v, %v", step, err)
	}
}
