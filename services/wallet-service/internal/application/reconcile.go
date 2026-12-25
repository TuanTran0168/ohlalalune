package application

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/payment"
)

// Notice is a sign of the gateway that something happened. It is never believed:
// it only makes this side ask earlier.
type Notice struct {
	PaymentID string
	ChargeID  string // for signs that only name the money
}

type NoticeBoard interface {
	// Nudge makes the errand of a payment due now. Unknown payments are ignored.
	Nudge(ctx context.Context, notice Notice) error
}

// PaymentBooks is what this side wrote down.
type PaymentBooks interface {
	Find(ctx context.Context, paymentID string) (payment.Payment, error)
	// ListPaid returns the payments created since then for which money came in.
	ListPaid(ctx context.Context, since time.Time) ([]payment.Payment, error)
}

type Difference struct {
	PaymentID string
	Reason    string
}

type Reconciliation struct {
	Compared int
	// Late were paid at the gateway and not yet here. They have been nudged.
	Late        int
	Differences []Difference
}

const (
	reconcileEvery = time.Hour
	reconcileLimit = 5 * time.Minute
	// ReconcileWindow is longer than any payment stays open, twice over, so that
	// a day without the wallet is still looked at.
	ReconcileWindow = 48 * time.Hour
	// settlingTime is how long both sides may disagree because the news is on its way.
	settlingTime = time.Minute
)

// Reconciler compares both books. Everything else trusts single answers; this is
// what notices when one of them never came or was wrong.
type Reconciler struct {
	Gateway  Gateway
	Books    PaymentBooks
	Notices  NoticeBoard
	Now      func() time.Time
	Logger   *slog.Logger
	Observer func(Reconciliation)
}

func (reconciler Reconciler) Run(ctx context.Context) error {
	for {
		result, err := reconciler.Compare(ctx, reconciler.Now().Add(-ReconcileWindow))
		switch {
		case err != nil && ctx.Err() == nil:
			reconciler.Logger.Warn("the books were not compared", "error", err)
		case err == nil:
			for _, difference := range result.Differences {
				reconciler.Logger.Error("the books of the gateway say something else", "paymentId", difference.PaymentID, "reason", difference.Reason)
			}
			reconciler.Observer(result)
		}
		if !pause(ctx, reconcileEvery) {
			return nil
		}
	}
}

func (reconciler Reconciler) Compare(ctx context.Context, since time.Time) (Reconciliation, error) {
	ctx, cancel := context.WithTimeout(ctx, reconcileLimit)
	defer cancel()
	var result Reconciliation
	disagree := func(paymentID, reason string) {
		result.Differences = append(result.Differences, Difference{paymentID, reason})
	}
	// Read before the other book: what is paid here by now must be paid there later.
	// What was created in the first moments of the window may be outside of it there.
	paidHere, err := reconciler.Books.ListPaid(ctx, since.Add(settlingTime))
	if err != nil {
		return result, err
	}
	paidThere := map[string]bool{}
	err = reconciler.Gateway.Visit(ctx, since, func(seen payment.Observation) error {
		result.Compared++
		known, err := reconciler.Books.Find(ctx, seen.PaymentID)
		if errors.Is(err, payment.ErrNotFound) {
			disagree(seen.PaymentID, "unknown here")
			return nil
		}
		if err != nil {
			return err
		}
		if known.Price != seen.Price {
			disagree(known.ID, fmt.Sprintf("%d %s here and %d %s there", known.Price.Amount, known.Price.Currency, seen.Price.Amount, seen.Price.Currency))
		}
		if seen.Session != payment.SessionPaid {
			return nil
		}
		paidThere[known.ID] = true
		if known.Observe(seen).IsTaken {
			if known.SessionID == "" {
				disagree(known.ID, "paid on a page that is unknown here")
				return nil
			}
			result.Late++
			return reconciler.Notices.Nudge(ctx, Notice{PaymentID: known.ID})
		}
		return nil
	})
	if err != nil {
		return result, err
	}
	for _, known := range paidHere {
		if !paidThere[known.ID] {
			disagree(known.ID, "paid here and not there")
		}
	}
	return result, nil
}
