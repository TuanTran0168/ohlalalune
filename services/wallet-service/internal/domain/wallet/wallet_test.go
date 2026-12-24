package wallet

import (
	"math/rand/v2"
	"testing"
	"time"
)

var now = time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC)

func TestExecute(t *testing.T) {
	for name, testCase := range map[string]struct {
		balance  int64
		command  Command
		open     OpenCharge
		declined DeclineReason
		after    int64
	}{
		"a charge takes points":             {balance: 100, command: Command{Kind: Charge, Points: 40}, after: 60},
		"the last points can be spent":      {balance: 40, command: Command{Kind: Charge, Points: 40}, after: 0},
		"a charge needs enough points":      {balance: 39, command: Command{Kind: Charge, Points: 40}, declined: DeclinedInsufficientPoints, after: 39},
		"a charge in time":                  {balance: 40, command: Command{Kind: Charge, Points: 40, ExpiresAt: now.Add(time.Second)}, after: 0},
		"a charge nobody waits for":         {balance: 40, command: Command{Kind: Charge, Points: 40, ExpiresAt: now}, declined: DeclinedTooLate, after: 40},
		"a refund returns a charge":         {balance: 0, command: Command{Kind: Refund, Points: 40}, open: OpenCharge{Points: 40}, after: 40},
		"a refund needs a charge":           {balance: 0, command: Command{Kind: Refund, Points: 40}, declined: DeclinedNoSuchCharge},
		"a refund returns exactly as much":  {balance: 0, command: Command{Kind: Refund, Points: 41}, open: OpenCharge{Points: 40}, declined: DeclinedNoSuchCharge},
		"a gift adds points":                {balance: 1, command: Command{Kind: Gift, Points: 100}, after: 101},
		"a gift cannot overfill the wallet": {balance: 1, command: Command{Kind: Gift, Points: MaximumBalance}, declined: DeclinedBalanceTooHigh, after: 1},
	} {
		t.Run(name, func(t *testing.T) {
			after, outcome := Wallet{Balance: testCase.balance, Revision: 5}.Execute(testCase.command, testCase.open, now)
			if outcome.Declined != testCase.declined || after.Balance != testCase.after || outcome.Balance != testCase.after {
				t.Fatalf("got %q with %d points", outcome.Declined, after.Balance)
			}
			if hasMoved := after.Revision == 6; hasMoved != outcome.IsApplied() {
				t.Errorf("revision %d after %q", after.Revision, outcome.Declined)
			}
		})
	}
}

// Whatever happens in whatever order, the ledger adds up and nobody owes points.
func TestTheLedgerAlwaysAddsUp(t *testing.T) {
	random := rand.New(rand.NewPCG(1, 2))
	kinds := []Kind{Charge, Refund, Gift}
	for range 200 {
		wallet, sum := Wallet{}, int64(0)
		var open OpenCharge
		for range 100 {
			command := Command{Kind: kinds[random.IntN(len(kinds))], Points: random.Int64N(50) + 1}
			if command.Kind == Refund && random.IntN(2) == 0 {
				command.Points = max(1, open.Points)
			}
			var outcome Outcome
			wallet, outcome = wallet.Execute(command, open, now)
			sum += outcome.Movement()
			switch {
			case outcome.IsApplied() && command.Kind == Charge:
				open = OpenCharge{Points: command.Points}
			case outcome.IsApplied() && command.Kind == Refund:
				open = OpenCharge{}
			}
			if wallet.Balance < 0 || wallet.Balance != sum {
				t.Fatalf("balance %d, ledger %d", wallet.Balance, sum)
			}
		}
	}
}
