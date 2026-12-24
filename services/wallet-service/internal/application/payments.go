package application

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/payment"
)

// ErrRefused is an answer of the gateway that will not change by asking again.
var ErrRefused = errors.New("the gateway refused")

// Gateway takes the money. Every call may be repeated with the same payment
// without asking anybody for money twice, and has a time limit of its own.
type Gateway interface {
	// Open returns the same session for the same payment. ErrRefused is final.
	Open(ctx context.Context, asked payment.Payment) (payment.Session, error)
	Look(ctx context.Context, sessionID string) (payment.Observation, error)
	// Close stops a session, or tells that it was paid before that.
	Close(ctx context.Context, sessionID string) (payment.Observation, error)
	// Refund returns everything, once. ErrRefused means that it never will.
	Refund(ctx context.Context, paid payment.Payment, attempt int) (payment.RefundStatus, error)
	// Visit goes through all sessions opened since then.
	Visit(ctx context.Context, since time.Time, visit func(payment.Observation) error) error
}

// PaymentStores share one transaction.
type PaymentStores interface {
	// Lock returns payment.ErrNotFound, or holds the payment until the end of the
	// transaction.
	Lock(ctx context.Context, paymentID string) (payment.Payment, error)
	// Insert reports false when the payment exists already.
	Insert(ctx context.Context, asked payment.Payment) (isNew bool, err error)
	Save(ctx context.Context, changed payment.Payment) error
	// Plan says when the next errand is due, zero for none. A notice that came in
	// since the errand was claimed makes it due at once.
	Plan(ctx context.Context, paymentID string, dueAt time.Time) error
	Announce(ctx context.Context, changed payment.Payment) error
}

type PaymentWork interface {
	Run(ctx context.Context, work func(ctx context.Context, stores PaymentStores) error) error
}

type PaymentCommandKind string

const (
	PaymentOpen   PaymentCommandKind = "open"
	PaymentCancel PaymentCommandKind = "cancel"
	PaymentRefund PaymentCommandKind = "refund"
)

type PaymentCommand struct {
	Kind    PaymentCommandKind
	Request payment.Request // only the identifier for a cancel or a refund
}

// TakePaymentCommand writes down what is wanted and asks nobody. The gateway may
// be slow or away, and commands of other payments wait behind this one.
type TakePaymentCommand struct {
	Work   PaymentWork
	Now    func() time.Time
	Logger *slog.Logger
}

func (useCase TakePaymentCommand) Execute(ctx context.Context, command PaymentCommand) error {
	return useCase.Work.Run(ctx, func(ctx context.Context, stores PaymentStores) error {
		now := useCase.Now()
		if command.Kind == PaymentOpen {
			step := payment.New(command.Request, now)
			isNew, err := stores.Insert(ctx, step.Payment)
			if err != nil {
				return err
			}
			if isNew {
				return record(ctx, stores, step, now, now)
			}
		}
		current, err := stores.Lock(ctx, command.Request.ID)
		if errors.Is(err, payment.ErrNotFound) {
			useCase.Logger.Error("a command for an unknown payment", "kind", command.Kind, "paymentId", command.Request.ID)
			return nil
		}
		if err != nil {
			return err
		}
		step, err := follow(current, command.Kind)
		if err != nil {
			// The sender is mistaken. Believing it would give money away.
			useCase.Logger.Error("a payment cannot do this", "kind", command.Kind, "paymentId", current.ID, "status", current.Status)
			return nil
		}
		if !step.IsTaken {
			// Asked again, because the first answer may be what got lost.
			if current.IsNews() {
				return stores.Announce(ctx, current)
			}
			return nil
		}
		return record(ctx, stores, step, now, now)
	})
}

func follow(current payment.Payment, kind PaymentCommandKind) (payment.Step, error) {
	switch kind {
	case PaymentCancel:
		return current.Cancel(), nil
	case PaymentRefund:
		return current.AskRefund()
	default:
		return payment.Step{Payment: current}, nil
	}
}

// record keeps a step, its announcement and the next errand together.
func record(ctx context.Context, stores PaymentStores, step payment.Step, now, dueAt time.Time) error {
	if step.IsTaken {
		if err := stores.Save(ctx, step.Payment); err != nil {
			return err
		}
	}
	if step.Payment.Errand(now) == payment.ErrandNone {
		dueAt = time.Time{}
	}
	if err := stores.Plan(ctx, step.Payment.ID, dueAt); err != nil || !step.Announces {
		return err
	}
	return stores.Announce(ctx, step.Payment)
}

// ClaimedErrand is a payment only this instance goes to the gateway for, until
// the lease ends.
type ClaimedErrand struct {
	Payment  payment.Payment
	Failures int // since the last time the gateway answered
}

type ErrandBoard interface {
	// Claim takes the errand that is due longest, if there is one.
	Claim(ctx context.Context, now time.Time, lease time.Duration) (claimed ClaimedErrand, exists bool, err error)
	Postpone(ctx context.Context, paymentID string, until time.Time) error
}

const (
	clerkEvery = 500 * time.Millisecond
	// clerkHands is how many payments one instance asks the gateway about at once.
	clerkHands = 8
	// errandLimit is shorter than the lease: whoever holds an errand has given up
	// before somebody else may take it.
	errandLimit = 20 * time.Second
	errandLease = 30 * time.Second
)

type ErrandObserver func(errand payment.Errand, err error)

// Clerk runs the errands at the gateway. No transaction is open while the
// gateway thinks: what is wanted was written before, and the answer after.
type Clerk struct {
	Work     PaymentWork
	Board    ErrandBoard
	Gateway  Gateway
	Now      func() time.Time
	Logger   *slog.Logger
	Observer ErrandObserver
	// Patience is how long to leave the gateway alone after so many failures.
	Patience func(failures int) time.Duration
}

// Run keeps the hands apart, so that one slow answer holds up one hand only.
func (clerk Clerk) Run(ctx context.Context) error {
	var hands sync.WaitGroup
	for range clerkHands {
		hands.Go(func() { clerk.work(ctx) })
	}
	hands.Wait()
	return nil
}

func (clerk Clerk) work(ctx context.Context) {
	for ctx.Err() == nil {
		isBusy, err := clerk.WorkOnce(ctx)
		if err != nil && ctx.Err() == nil {
			clerk.Logger.Warn("payments wait for the next round", "error", err)
		}
		if !isBusy && !pause(ctx, clerkEvery) {
			return
		}
	}
}

// WorkOnce runs one errand and reports whether there was one.
func (clerk Clerk) WorkOnce(ctx context.Context) (isBusy bool, err error) {
	claimed, exists, err := clerk.Board.Claim(ctx, clerk.Now(), errandLease)
	if err != nil || !exists {
		return false, err
	}
	clerk.run(ctx, claimed)
	return true, nil
}

func (clerk Clerk) run(ctx context.Context, claimed ClaimedErrand) {
	ctx, cancel := context.WithTimeout(ctx, errandLimit)
	defer cancel()
	errand := claimed.Payment.Errand(clerk.Now())
	err := clerk.carryOut(ctx, errand, claimed)
	clerk.Observer(errand, err)
	if err == nil || ctx.Err() != nil {
		return // after a timeout the lease ends by itself
	}
	clerk.Logger.Warn("the gateway did not help", "errand", errand, "paymentId", claimed.Payment.ID, "failures", claimed.Failures, "error", err)
	if err := clerk.Board.Postpone(ctx, claimed.Payment.ID, clerk.Now().Add(clerk.Patience(claimed.Failures))); err != nil {
		clerk.Logger.Warn("an errand waits for its lease to end", "paymentId", claimed.Payment.ID, "error", err)
	}
}

func (clerk Clerk) carryOut(ctx context.Context, errand payment.Errand, claimed ClaimedErrand) error {
	next, err := clerk.ask(ctx, errand, claimed)
	if err != nil {
		return err
	}
	return clerk.Work.Run(ctx, func(ctx context.Context, stores PaymentStores) error {
		// What the payment was when the gateway was asked may be over by now.
		current, err := stores.Lock(ctx, claimed.Payment.ID)
		if err != nil {
			return err
		}
		step, now := next(current), clerk.Now()
		return record(ctx, stores, step, now, step.Payment.AskAgainAt(now))
	})
}

// ask talks to the gateway and returns what its answer means for a payment.
func (clerk Clerk) ask(ctx context.Context, errand payment.Errand, claimed ClaimedErrand) (func(payment.Payment) payment.Step, error) {
	asked := claimed.Payment
	switch errand {
	case payment.ErrandOpen:
		session, err := clerk.Gateway.Open(ctx, asked)
		if errors.Is(err, ErrRefused) {
			clerk.Logger.Error("the gateway does not take this payment", "paymentId", asked.ID, "error", err)
			return payment.Payment.Refused, nil
		}
		return func(current payment.Payment) payment.Step { return current.Opened(session) }, err
	case payment.ErrandLapse:
		return payment.Payment.Lapse, nil
	case payment.ErrandLook:
		seen, err := clerk.Gateway.Look(ctx, asked.SessionID)
		return func(current payment.Payment) payment.Step { return current.Observe(seen) }, err
	case payment.ErrandClose:
		seen, err := clerk.Gateway.Close(ctx, asked.SessionID)
		return func(current payment.Payment) payment.Step { return current.Observe(seen) }, err
	case payment.ErrandRefund:
		status, err := clerk.Gateway.Refund(ctx, asked, claimed.Failures)
		if errors.Is(err, ErrRefused) {
			clerk.Logger.Error("the gateway does not return the money", "paymentId", asked.ID, "error", err)
			status, err = payment.RefundFailed, nil
		}
		return func(current payment.Payment) payment.Step { return current.RefundAnswered(status, clerk.Now()) }, err
	default:
		return func(current payment.Payment) payment.Step { return payment.Step{Payment: current} }, nil
	}
}

// pause returns false when the context ended first.
func pause(ctx context.Context, delay time.Duration) bool {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}
