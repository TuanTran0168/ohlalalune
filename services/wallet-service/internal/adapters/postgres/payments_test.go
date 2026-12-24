package postgres

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/payment"
)

const payLimit = 10 * time.Minute

// pretendedGateway keeps the money and does what a test tells it.
type pretendedGateway struct {
	guard     sync.Mutex
	sessions  map[string]*payment.Observation
	refunds   map[string]int
	opened    int
	trouble   error
	whileBusy func() // runs before an answer is given
}

func newPretendedGateway() *pretendedGateway {
	return &pretendedGateway{sessions: map[string]*payment.Observation{}, refunds: map[string]int{}}
}

func (gateway *pretendedGateway) enter() (leave func()) {
	if gateway.whileBusy != nil {
		gateway.whileBusy()
	}
	gateway.guard.Lock()
	return gateway.guard.Unlock
}

func (gateway *pretendedGateway) Open(_ context.Context, asked payment.Payment) (payment.Session, error) {
	defer gateway.enter()()
	if gateway.trouble != nil {
		return payment.Session{}, gateway.trouble
	}
	id := "cs_" + asked.ID
	if gateway.sessions[id] == nil {
		gateway.opened++
		gateway.sessions[id] = &payment.Observation{Session: payment.SessionOpen, PaymentID: asked.ID, Price: asked.Price}
	}
	return payment.Session{ID: id, PayURL: "https://pay.example/" + id}, nil
}

func (gateway *pretendedGateway) Look(_ context.Context, sessionID string) (payment.Observation, error) {
	seen := gateway.read(sessionID)
	if gateway.whileBusy != nil {
		gateway.whileBusy()
	}
	return seen, gateway.trouble
}

func (gateway *pretendedGateway) read(sessionID string) payment.Observation {
	gateway.guard.Lock()
	defer gateway.guard.Unlock()
	return *gateway.sessions[sessionID]
}

func (gateway *pretendedGateway) Close(_ context.Context, sessionID string) (payment.Observation, error) {
	defer gateway.enter()()
	if found := gateway.sessions[sessionID]; found.Session == payment.SessionOpen {
		found.Session = payment.SessionExpired
	}
	return *gateway.sessions[sessionID], gateway.trouble
}

func (gateway *pretendedGateway) Refund(_ context.Context, paid payment.Payment, _ int) (payment.RefundStatus, error) {
	defer gateway.enter()()
	if gateway.trouble == nil {
		gateway.refunds[paid.ID]++
	}
	return payment.RefundSucceeded, gateway.trouble
}

func (gateway *pretendedGateway) Visit(_ context.Context, _ time.Time, visit func(payment.Observation) error) error {
	for _, seen := range gateway.sessions {
		if err := visit(*seen); err != nil {
			return err
		}
	}
	return nil
}

func (gateway *pretendedGateway) pay(paymentID string) {
	gateway.guard.Lock()
	defer gateway.guard.Unlock()
	found := gateway.sessions["cs_"+paymentID]
	found.Session, found.ChargeID = payment.SessionPaid, "pi_"+paymentID
}

type till struct {
	t       *testing.T
	gateway *pretendedGateway
	now     time.Time
}

// newTill begins with no errands of earlier tests on the board.
func newTill(t *testing.T) *till {
	t.Helper()
	if _, err := pool.Exec(t.Context(), `UPDATE payments SET due_at = NULL`); err != nil {
		t.Fatal(err)
	}
	return &till{t, newPretendedGateway(), time.Now().Truncate(time.Millisecond)}
}

func (till *till) clock() time.Time { return till.now }

func (till *till) send(kind application.PaymentCommandKind, paymentID string) {
	till.t.Helper()
	command := application.PaymentCommand{Kind: kind, Request: payment.Request{
		ID: paymentID, Price: payment.Money{Amount: 120_000, Currency: "vnd"}, Description: "Đêm nhung đỏ", ReturnPath: "/shows/one", ExpiresAt: till.now.Add(payLimit),
	}}
	useCase := application.TakePaymentCommand{Work: PaymentWork{pool}, Now: till.clock, Logger: slog.New(slog.DiscardHandler)}
	if err := useCase.Execute(till.t.Context(), command); err != nil {
		till.t.Fatal(err)
	}
}

func (till *till) clerk() application.Clerk {
	return application.Clerk{
		Work: PaymentWork{pool}, Board: Payments{pool}, Gateway: till.gateway, Now: till.clock, Logger: slog.New(slog.DiscardHandler),
		Observer: func(payment.Errand, error) {}, Patience: func(int) time.Duration { return time.Minute },
	}
}

// work runs everything that is due.
func (till *till) work() (errands int) {
	till.t.Helper()
	for {
		isBusy, err := till.clerk().WorkOnce(till.t.Context())
		if err != nil {
			till.t.Fatal(err)
		}
		if !isBusy {
			return errands
		}
		errands++
	}
}

func (till *till) expect(paymentID string, want payment.Status) payment.Payment {
	till.t.Helper()
	found, err := Payments{pool}.Find(till.t.Context(), paymentID)
	if err != nil || found.Status != want {
		till.t.Fatalf("%s, %v, wanted %s", found.Status, err, want)
	}
	return found
}

func announced(t *testing.T, paymentID string) string {
	t.Helper()
	var statuses []string
	if err := pool.QueryRow(t.Context(),
		`SELECT coalesce(array_agg(payload->'data'->>'status' ORDER BY id), '{}') FROM outbox_messages WHERE message_key = $1`, paymentID).Scan(&statuses); err != nil {
		t.Fatal(err)
	}
	return strings.Join(statuses, " ")
}

func TestAPaymentFromTheOrderToTheRefund(t *testing.T) {
	till, id := newTill(t), uuid.NewString()
	till.send(application.PaymentOpen, id)
	till.send(application.PaymentOpen, id)
	till.work()
	if found := till.expect(id, payment.StatusOpen); found.PayURL == "" || till.gateway.opened != 1 {
		t.Fatalf("%+v", found)
	}
	till.gateway.pay(id)
	if err := (Payments{pool}).Nudge(t.Context(), application.Notice{PaymentID: id}); err != nil {
		t.Fatal(err)
	}
	till.now = time.Now().Add(time.Second)
	till.work()
	till.expect(id, payment.StatusPaid)
	till.send(application.PaymentRefund, id)
	till.send(application.PaymentRefund, id)
	till.work()
	till.expect(id, payment.StatusRefunded)
	if till.gateway.refunds[id] != 1 {
		t.Errorf("returned %d times", till.gateway.refunds[id])
	}
	till.send(application.PaymentRefund, id) // the answer got lost, so it is asked again
	if got := announced(t, id); got != "open paid refunded refunded" {
		t.Errorf("announced %q", got)
	}
}

func TestWithoutANoticeTheGatewayIsAsked(t *testing.T) {
	till, id := newTill(t), uuid.NewString()
	till.send(application.PaymentOpen, id)
	till.work()
	till.gateway.pay(id)
	if till.work() != 0 {
		t.Error("it was asked again at once")
	}
	till.now = till.now.Add(20 * time.Second)
	till.work()
	till.expect(id, payment.StatusPaid)
}

func TestTheEndOfTime(t *testing.T) {
	till, unpaid, paid := newTill(t), uuid.NewString(), uuid.NewString()
	till.send(application.PaymentOpen, unpaid)
	till.send(application.PaymentOpen, paid)
	till.work()
	till.gateway.pay(paid)
	till.now = till.now.Add(payLimit)
	till.work()
	if found := till.expect(unpaid, payment.StatusClosed); found.CloseReason != payment.ClosedTooLate || till.gateway.read("cs_"+unpaid).Session != payment.SessionExpired {
		t.Errorf("%+v", found)
	}
	till.expect(paid, payment.StatusPaid)
}

func TestACancelWhileThePageIsOpened(t *testing.T) {
	till, id := newTill(t), uuid.NewString()
	till.send(application.PaymentOpen, id)
	till.gateway.whileBusy = func() {
		till.gateway.whileBusy = nil
		till.send(application.PaymentCancel, id)
	}
	till.work()
	till.now = till.now.Add(time.Minute)
	till.work()
	till.expect(id, payment.StatusClosed)
	if till.gateway.read("cs_"+id).Session != payment.SessionExpired || strings.Contains(announced(t, id), "open") {
		t.Error("a cancelled payment can still be paid")
	}
}

// The payer pays right after the wallet asked, and the bell rings before the
// wallet wrote the old answer down.
func TestANoticeDuringTheQuestionIsNotForgotten(t *testing.T) {
	till, id := newTill(t), uuid.NewString()
	till.send(application.PaymentOpen, id)
	till.work()
	till.now = time.Now().Add(20 * time.Second)
	till.gateway.whileBusy = func() {
		till.gateway.whileBusy = nil
		till.gateway.pay(id)
		if err := (Payments{pool}).Nudge(t.Context(), application.Notice{PaymentID: id}); err != nil {
			t.Fatal(err)
		}
	}
	till.work()
	till.expect(id, payment.StatusPaid)
}

func TestTroubleAtTheGateway(t *testing.T) {
	till, later, refused := newTill(t), uuid.NewString(), uuid.NewString()
	till.gateway.trouble = errors.New("timeout")
	till.send(application.PaymentOpen, later)
	if errands := till.work(); errands != 1 {
		t.Fatalf("%d errands, it should have been left alone", errands)
	}
	till.expect(later, payment.StatusRequested)
	till.gateway.trouble = nil
	till.now = till.now.Add(time.Minute)
	till.work()
	till.expect(later, payment.StatusOpen)

	till.gateway.trouble = application.ErrRefused
	till.send(application.PaymentOpen, refused)
	till.work()
	if found := till.expect(refused, payment.StatusClosed); found.CloseReason != payment.ClosedRefused {
		t.Errorf("%+v", found)
	}
}

func TestManyHandsRunEveryErrandOnce(t *testing.T) {
	const payments, hands = 60, 12
	till := newTill(t)
	for range payments {
		till.send(application.PaymentOpen, uuid.NewString())
	}
	var group sync.WaitGroup
	var errands atomic.Int64
	for range hands {
		group.Go(func() {
			for {
				isBusy, err := till.clerk().WorkOnce(t.Context())
				if err != nil {
					t.Error(err)
				}
				if !isBusy {
					return
				}
				errands.Add(1)
			}
		})
	}
	group.Wait()
	if errands.Load() != payments || till.gateway.opened != payments {
		t.Fatalf("%d errands opened %d pages", errands.Load(), till.gateway.opened)
	}
}

func TestMistakenCommandsMoveNoMoney(t *testing.T) {
	till, id := newTill(t), uuid.NewString()
	till.send(application.PaymentRefund, uuid.NewString())
	till.send(application.PaymentOpen, id)
	till.work()
	till.send(application.PaymentRefund, id)
	till.work()
	till.expect(id, payment.StatusOpen)
	if len(till.gateway.refunds) != 0 {
		t.Error("money went back that never came")
	}
	if _, err := pool.Exec(t.Context(), `DELETE FROM payment_trail WHERE payment_id = $1`, id); err == nil {
		t.Error("the trail can be wiped")
	}
}

func TestTheBooksAreCompared(t *testing.T) {
	till, fine, late := newTill(t), uuid.NewString(), uuid.NewString()
	// Payments of other tests are paid at gateways that are gone.
	since := time.Now().Add(-time.Minute)
	till.now = till.now.Add(time.Hour)
	for _, id := range []string{fine, late} {
		till.send(application.PaymentOpen, id)
	}
	till.work()
	till.gateway.pay(late)
	compare := func() application.Reconciliation {
		t.Helper()
		reconciler := application.Reconciler{Gateway: till.gateway, Books: Payments{pool}, Notices: Payments{pool}, Now: till.clock, Logger: slog.New(slog.DiscardHandler)}
		result, err := reconciler.Compare(t.Context(), since.Add(30*time.Minute))
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	if result := compare(); result.Compared != 2 || result.Late != 1 || len(result.Differences) != 0 {
		t.Fatalf("%+v", result)
	}
	till.work()
	till.expect(late, payment.StatusPaid)

	till.gateway.sessions["cs_"+fine].Price.Amount = 1
	till.gateway.sessions["cs_"+late].Session = payment.SessionOpen
	till.gateway.sessions["stranger"] = &payment.Observation{Session: payment.SessionPaid, PaymentID: "stranger"}
	if result := compare(); result.Late != 0 || len(result.Differences) != 3 {
		t.Fatalf("%+v", result)
	}
}
