// Package application holds what the wallet does and the ports it needs.
package application

import (
	"context"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/wallet"
)

// Stores share one transaction, so the movement of points, the memory of the
// command and the answer happen together or not at all.
type Stores interface {
	// Lock opens the wallet of a guest, creating it when it is new, and holds it
	// until the transaction ends.
	Lock(ctx context.Context, guestID string) (wallet.Wallet, error)
	// FindOutcome returns the answer a command got before, if any.
	FindOutcome(ctx context.Context, commandID string) (outcome wallet.Outcome, exists bool, err error)
	FindOpenCharge(ctx context.Context, guestID, referenceID string) (wallet.OpenCharge, error)
	Save(ctx context.Context, changed wallet.Wallet, outcome wallet.Outcome) error
	Announce(ctx context.Context, outcome wallet.Outcome) error
}

type UnitOfWork interface {
	Run(ctx context.Context, work func(ctx context.Context, stores Stores) error) error
}

// ExecuteCommand carries out every command once, however often it arrives. A
// repeated command is answered again, because the first answer may be what got
// lost.
type ExecuteCommand struct {
	Work UnitOfWork
	Now  func() time.Time
}

func (useCase ExecuteCommand) Execute(ctx context.Context, command wallet.Command) (outcome wallet.Outcome, isRepeated bool, err error) {
	err = useCase.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		// The lock comes first: two copies of a command then meet here, and the
		// second one finds the outcome of the first.
		current, err := stores.Lock(ctx, command.GuestID)
		if err != nil {
			return err
		}
		if outcome, isRepeated, err = stores.FindOutcome(ctx, command.ID); err != nil {
			return err
		}
		if !isRepeated {
			if outcome, err = decide(ctx, stores, current, command, useCase.Now()); err != nil {
				return err
			}
		}
		return stores.Announce(ctx, outcome)
	})
	return outcome, isRepeated, err
}

func decide(ctx context.Context, stores Stores, current wallet.Wallet, command wallet.Command, now time.Time) (wallet.Outcome, error) {
	var open wallet.OpenCharge
	if command.Kind == wallet.Refund {
		var err error
		if open, err = stores.FindOpenCharge(ctx, command.GuestID, command.ReferenceID); err != nil {
			return wallet.Outcome{}, err
		}
	}
	changed, outcome := current.Execute(command, open, now)
	return outcome, stores.Save(ctx, changed, outcome)
}
