package points

import (
	"errors"
	"testing"
	"time"
)

func TestCheck(t *testing.T) {
	now := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)
	good := Voucher{Points: 50, MaximumUses: 10, ExpiresAt: now.Add(time.Hour)}
	if err := good.Check(now); err != nil {
		t.Error(err)
	}
	for name, change := range map[string]func(*Voucher){
		"no points":        func(voucher *Voucher) { voucher.Points = 0 },
		"too many points":  func(voucher *Voucher) { voucher.Points = maximumVoucherPoints + 1 },
		"no uses":          func(voucher *Voucher) { voucher.MaximumUses = 0 },
		"too many uses":    func(voucher *Voucher) { voucher.MaximumUses = maximumVoucherUses + 1 },
		"ended already":    func(voucher *Voucher) { voucher.ExpiresAt = now },
		"never really end": func(voucher *Voucher) { voucher.ExpiresAt = now.Add(longestVoucher) },
	} {
		wrong := good
		change(&wrong)
		if err := wrong.Check(now); !errors.Is(err, ErrInvalidVoucher) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestHintDoesNotGiveTheCodeAway(t *testing.T) {
	if got := (Voucher{Code: "ABCDEFGH23"}).Hint(); got != "…H23" {
		t.Errorf("got %q", got)
	}
}

func TestCleanCode(t *testing.T) {
	if got := CleanCode(" abcde-fgh23 "); got != "ABCDEFGH23" {
		t.Errorf("got %q", got)
	}
}
