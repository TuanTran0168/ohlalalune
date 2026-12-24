package application

import (
	"context"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/points"
)

const (
	welcomeSource = "welcome"
	voucherSource = "voucher:"
)

var (
	limitVouchersPerGuest   = RateLimit{Action: "voucher", Count: 10, Per: time.Minute}
	limitVouchersPerAddress = RateLimit{Action: "voucher-address", Count: 60, Per: time.Minute}
)

// Points shows the balance and hands out gifts. The balance here is a copy to
// look at; whether it is enough for something is decided by the wallet alone.
type Points struct {
	Work    UnitOfWork
	Limiter RateLimiter
	Clock   Clock
}

func (gifts Points) Balance(ctx context.Context, visitor guest.Guest) (Balance, error) {
	return gifts.Work.Direct().Points.FindBalance(ctx, visitor.ID)
}

// Welcome gives every guest points once. Asking again changes nothing.
func (gifts Points) Welcome(ctx context.Context, visitor guest.Guest) error {
	return gifts.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		isNew, err := stores.Points.RecordGift(ctx, visitor.ID, welcomeSource, gifts.Clock.Now())
		if err != nil || !isNew {
			return err
		}
		return stores.Wallet.Command(ctx, giftOf(visitor.ID, welcomeSource, points.Welcome))
	})
}

func (gifts Points) Redeem(ctx context.Context, visitor guest.Guest, rawCode, networkAddress string) (int64, error) {
	if !gifts.Limiter.Allow(ctx, limitVouchersPerGuest, visitor.ID) || !gifts.Limiter.Allow(ctx, limitVouchersPerAddress, networkAddress) {
		return 0, ErrRateLimited
	}
	code, now := points.CleanCode(rawCode), gifts.Clock.Now()
	var given int64
	err := gifts.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		isNew, err := stores.Points.RecordGift(ctx, visitor.ID, voucherSource+code, now)
		if err != nil {
			return err
		}
		if !isNew {
			return ErrVoucherUsed
		}
		if given, err = stores.Points.UseVoucher(ctx, code, now); err != nil {
			return err
		}
		return stores.Wallet.Command(ctx, giftOf(visitor.ID, voucherSource+code, given))
	})
	return given, err
}

func giftOf(guestID, source string, amount int64) WalletCommand {
	return WalletCommand{ID: "gift:" + source + ":" + guestID, GuestID: guestID, Kind: WalletGift, Points: amount, ReferenceID: source}
}
