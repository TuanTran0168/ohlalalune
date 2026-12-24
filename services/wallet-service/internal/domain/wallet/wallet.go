// Package wallet holds the rules for moving points. Points are not money: they
// cannot be bought and cannot be paid out.
package wallet

import "time"

type Kind string

const (
	Charge Kind = "charge"
	Refund Kind = "refund"
	Gift   Kind = "gift"
)

type DeclineReason string

const (
	DeclinedNot                DeclineReason = ""
	DeclinedInsufficientPoints DeclineReason = "insufficient_points"
	DeclinedNoSuchCharge       DeclineReason = "no_such_charge"
	DeclinedBalanceTooHigh     DeclineReason = "balance_too_high"
	DeclinedTooLate            DeclineReason = "too_late"
)

// MaximumBalance keeps a mistake in a gift from becoming a fortune.
const MaximumBalance = 1_000_000

type Command struct {
	ID          string
	GuestID     string
	Kind        Kind
	Points      int64
	ReferenceID string
	ExpiresAt   time.Time // zero when the command is always welcome
}

type Wallet struct {
	GuestID  string
	Balance  int64
	Revision int64
}

// OpenCharge is what a guest paid for one reference and has not got back.
type OpenCharge struct{ Points int64 }

// Outcome is the answer to a command. It is stored, so that a command which
// arrives again gets the same answer.
type Outcome struct {
	Command
	Declined DeclineReason
	Balance  int64
	Revision int64
}

func (outcome Outcome) IsApplied() bool { return outcome.Declined == DeclinedNot }

// Movement is the change of the balance, as it is written in the ledger.
func (outcome Outcome) Movement() int64 {
	switch {
	case !outcome.IsApplied():
		return 0
	case outcome.Kind == Charge:
		return -outcome.Points
	default:
		return outcome.Points
	}
}

// Execute decides about one command. `open` is the charge a refund speaks of.
// A refund is never believed blindly: a mistake of the caller must not create
// points out of nothing.
func (wallet Wallet) Execute(command Command, open OpenCharge, now time.Time) (Wallet, Outcome) {
	outcome := Outcome{Command: command, Declined: wallet.objection(command, open, now)}
	if outcome.IsApplied() {
		wallet.Balance += outcome.Movement()
		wallet.Revision++
	}
	outcome.Balance, outcome.Revision = wallet.Balance, wallet.Revision
	return wallet, outcome
}

func (wallet Wallet) objection(command Command, open OpenCharge, now time.Time) DeclineReason {
	switch command.Kind {
	case Charge:
		// The guest was told that nothing was paid, and may have ordered again.
		if !command.ExpiresAt.IsZero() && !now.Before(command.ExpiresAt) {
			return DeclinedTooLate
		}
		if command.Points > wallet.Balance {
			return DeclinedInsufficientPoints
		}
	case Refund:
		if open.Points == 0 || open.Points != command.Points {
			return DeclinedNoSuchCharge
		}
	case Gift:
		if wallet.Balance+command.Points > MaximumBalance {
			return DeclinedBalanceTooHigh
		}
	}
	return DeclinedNot
}
