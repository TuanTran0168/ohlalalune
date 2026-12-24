// Package points holds the rules for giving points away. Taking them is the
// business of the wallet service.
package points

import (
	"errors"
	"strings"
	"time"
)

// Welcome is what a new guest finds in the wallet.
const Welcome = 100

const (
	maximumVoucherPoints = 10_000
	maximumVoucherUses   = 100_000
	longestVoucher       = 366 * 24 * time.Hour
)

var ErrInvalidVoucher = errors.New("the points, the uses or the end of the voucher are out of range")

type Voucher struct {
	Code        string
	Points      int64
	MaximumUses int
	Used        int
	ExpiresAt   time.Time
}

func (voucher Voucher) Check(now time.Time) error {
	isLasting := voucher.ExpiresAt.After(now) && voucher.ExpiresAt.Before(now.Add(longestVoucher))
	if voucher.Points < 1 || voucher.Points > maximumVoucherPoints || voucher.MaximumUses < 1 || voucher.MaximumUses > maximumVoucherUses || !isLasting {
		return ErrInvalidVoucher
	}
	return nil
}

const visibleCharacters = 3

// Hint is enough to recognise a voucher and too little to use it.
func (voucher Voucher) Hint() string {
	return "…" + voucher.Code[max(0, len(voucher.Code)-visibleCharacters):]
}

// CleanCode forgives what people do when they copy a code by hand.
func CleanCode(raw string) string {
	return strings.ToUpper(strings.NewReplacer(" ", "", "-", "").Replace(raw))
}
