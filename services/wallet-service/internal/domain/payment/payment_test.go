package payment

import (
	"errors"
	"math/rand/v2"
	"testing"
	"time"
)

var (
	now         = time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC)
	everyStatus = []Status{StatusRequested, StatusOpen, StatusClosing, StatusClosed, StatusPaid, StatusRefunding, StatusRefunded, StatusRefundFailed}
)

func request() Request {
	return Request{ID: "order", Price: Money{Amount: 120_000, Currency: "vnd"}, ExpiresAt: now.Add(10 * time.Minute)}
}

func in(status Status) Payment {
	payment := Payment{Request: request(), Status: status, CreatedAt: now}
	if status != StatusRequested {
		payment.SessionID = "session"
	}
	return payment
}

func TestEverySignLeadsToOneStep(t *testing.T) {
	paid, expired := Observation{Session: SessionPaid, ChargeID: "charge"}, Observation{Session: SessionExpired}
	for name, testCase := range map[string]struct {
		act   func(Payment) Step
		moves map[Status]Status // the statuses not named here must not move
	}{
		"cancel":    {Payment.Cancel, map[Status]Status{StatusRequested: StatusClosed, StatusOpen: StatusClosing}},
		"opened":    {func(payment Payment) Step { return payment.Opened(Session{ID: "session"}) }, map[Status]Status{StatusRequested: StatusOpen}},
		"refused":   {Payment.Refused, map[Status]Status{StatusRequested: StatusClosed}},
		"lapse":     {Payment.Lapse, map[Status]Status{StatusRequested: StatusClosed}},
		"seen open": {func(payment Payment) Step { return payment.Observe(Observation{Session: SessionOpen}) }, nil},
		"seen paid": {func(payment Payment) Step { return payment.Observe(paid) }, map[Status]Status{
			StatusRequested: StatusPaid, StatusOpen: StatusPaid, StatusClosing: StatusPaid, StatusClosed: StatusPaid,
		}},
		"seen expired":   {func(payment Payment) Step { return payment.Observe(expired) }, map[Status]Status{StatusOpen: StatusClosed, StatusClosing: StatusClosed}},
		"refund asked":   {func(payment Payment) Step { step, _ := payment.AskRefund(); return step }, map[Status]Status{StatusPaid: StatusRefunding}},
		"refund pending": {func(payment Payment) Step { return payment.RefundAnswered(RefundPending, now) }, nil},
		"refund done":    {func(payment Payment) Step { return payment.RefundAnswered(RefundSucceeded, now) }, map[Status]Status{StatusRefunding: StatusRefunded}},
		"refund failed": {func(payment Payment) Step { return payment.RefundAnswered(RefundFailed, now) }, map[Status]Status{
			StatusRefunding: StatusRefundFailed, StatusRefunded: StatusRefundFailed,
		}},
	} {
		t.Run(name, func(t *testing.T) {
			for _, status := range everyStatus {
				step := testCase.act(in(status))
				want, moves := testCase.moves[status]
				if !moves {
					want = status
				}
				if step.Payment.Status != want || step.IsTaken != moves || step.Announces != (moves && step.Payment.IsNews()) {
					t.Errorf("from %s: %+v, wanted %s", status, step, want)
				}
			}
		})
	}
}

func TestAPageOpenedAfterTheCancelIsClosed(t *testing.T) {
	cancelled := in(StatusRequested).Cancel().Payment
	step := cancelled.Opened(Session{ID: "late", PayURL: "https://pay.example"})
	if step.Payment.Status != StatusClosing || step.Payment.SessionID != "late" || step.Payment.PayURL != "" || step.Announces {
		t.Fatalf("%+v", step)
	}
	if closed := step.Payment.Observe(Observation{Session: SessionExpired}); closed.Payment.CloseReason != ClosedCancelled {
		t.Fatalf("%+v", closed)
	}
}

func TestOnlyPaidMoneyIsReturned(t *testing.T) {
	for _, status := range everyStatus {
		_, err := in(status).AskRefund()
		wasPaid := status == StatusPaid || status == StatusRefunding || status == StatusRefunded || status == StatusRefundFailed
		if errors.Is(err, ErrNotPaid) == wasPaid {
			t.Errorf("%s: %v", status, err)
		}
	}
}

func TestErrands(t *testing.T) {
	late := request().ExpiresAt
	for status, want := range map[Status][2]Errand{
		StatusRequested: {ErrandOpen, ErrandLapse}, StatusOpen: {ErrandLook, ErrandClose}, StatusClosing: {ErrandClose, ErrandClose},
		StatusClosed: {ErrandLook, ErrandLook}, StatusPaid: {ErrandNone, ErrandNone}, StatusRefunding: {ErrandRefund, ErrandRefund},
	} {
		if got := [2]Errand{in(status).Errand(now), in(status).Errand(late)}; got != want {
			t.Errorf("%s: %v", status, got)
		}
	}
	if at := in(StatusOpen).AskAgainAt(late.Add(-time.Second)); !at.Equal(late) {
		t.Errorf("the end is looked at too late: %v", at)
	}
	if New(request(), late).Payment.CloseReason != ClosedTooLate {
		t.Error("asked for money after its time")
	}
}

func TestARefundIsWatchedUntilNoBankCanRejectIt(t *testing.T) {
	refunded := in(StatusRefunding).RefundAnswered(RefundSucceeded, now).Payment
	clock, looks := now, 0
	for {
		next := refunded.AskAgainAt(clock)
		if next.IsZero() {
			break
		}
		if next.Sub(clock) > watchRefundAtLeast || !next.After(clock) {
			t.Fatalf("look %d comes after %v", looks, next.Sub(clock))
		}
		clock, looks = next, looks+1
	}
	if clock.Sub(now) < watchRefundsFor || looks > 60 {
		t.Fatalf("%d looks in %v", looks, clock.Sub(now))
	}
}

// gatewayModel is the only one that knows where the money is.
type gatewayModel struct {
	hasPage, isPaid, isExpired, isRefunded bool
}

func (gateway *gatewayModel) observation() Observation {
	switch {
	case gateway.isPaid:
		return Observation{Session: SessionPaid, ChargeID: "charge"}
	case gateway.isExpired:
		return Observation{Session: SessionExpired}
	default:
		return Observation{Session: SessionOpen}
	}
}

// However the payer, the seller and lost answers are mixed: what is said here in
// the end is where the money is.
func TestMoneyIsWhereItIsSaidToBe(t *testing.T) {
	random := rand.New(rand.NewPCG(5, 6))
	for round := range 2_000 {
		current, clock, gateway := New(request(), now).Payment, now, &gatewayModel{}
		take := func(step Step) { current = step.Payment }
		runErrand := func() {
			errand := current.Errand(clock)
			switch errand {
			case ErrandOpen:
				gateway.hasPage = true
			case ErrandClose:
				gateway.isExpired = !gateway.isPaid
			case ErrandRefund:
				gateway.isRefunded = true
			default:
			}
			if random.IntN(4) == 0 {
				return // the answer got lost
			}
			switch errand {
			case ErrandOpen:
				take(current.Opened(Session{ID: "session", PayURL: "url"}))
			case ErrandLapse:
				take(current.Lapse())
			case ErrandLook, ErrandClose:
				take(current.Observe(gateway.observation()))
			case ErrandRefund:
				take(current.RefundAnswered(RefundSucceeded, clock))
			case ErrandNone:
			}
		}
		wantsRefund := func() {
			if step, err := current.AskRefund(); err == nil {
				take(step)
			}
		}
		for range 12 {
			switch random.IntN(6) {
			case 0:
				if current.PayURL != "" && !gateway.isExpired {
					gateway.isPaid = true
				}
			case 1:
				take(current.Cancel())
			case 2:
				wantsRefund()
			case 3:
				clock = clock.Add(4 * time.Minute)
			default:
				runErrand()
			}
		}
		clock = clock.Add(time.Hour)
		for range 40 {
			runErrand()
		}
		switch current.Status {
		case StatusClosed:
			if gateway.isPaid {
				t.Fatalf("round %d: money was taken and nobody knows", round)
			}
		case StatusPaid:
			if !gateway.isPaid || gateway.isRefunded {
				t.Fatalf("round %d: there is no money", round)
			}
		case StatusRefunded:
			if !gateway.isPaid || !gateway.isRefunded {
				t.Fatalf("round %d: nothing went back", round)
			}
		default:
			t.Fatalf("round %d never came to an end: %s", round, current.Status)
		}
	}
}
