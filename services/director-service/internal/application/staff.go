package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/points"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

// Without the shared counter nobody could tell how many passwords were tried
// already, so these refuse instead of letting everybody through.
var (
	limitLoginsPerAccount = RateLimit{Action: "staff-login", Count: 5, Per: time.Minute, RefusesWhenUnsure: true}
	limitLoginsPerAddress = RateLimit{Action: "staff-login-address", Count: 20, Per: time.Minute, RefusesWhenUnsure: true}
)

type StaffSessions struct {
	Work        UnitOfWork
	Identifiers IdentifierGenerator
	Passwords   PasswordHasher
	Limiter     RateLimiter
	Clock       Clock
}

// Open returns a secret that is stored only as a hash.
func (sessions StaffSessions) Open(ctx context.Context, username, password, networkAddress string) (staff.Member, string, error) {
	if !sessions.Limiter.Allow(ctx, limitLoginsPerAddress, networkAddress) || !sessions.Limiter.Allow(ctx, limitLoginsPerAccount, username) {
		return staff.Member{}, "", ErrRateLimited
	}
	accounts := sessions.Work.Direct().Staff
	member, hash, err := accounts.FindByUsername(ctx, username)
	if err != nil && !errors.Is(err, ErrStaffUnknown) {
		return staff.Member{}, "", err
	}
	if isRight := sessions.Passwords.Matches(password, hash); !isRight || err != nil {
		return staff.Member{}, "", ErrWrongLogin
	}
	now := sessions.Clock.Now()
	secret := sessions.Identifiers.NewSecret()
	return member, secret, errors.Join(
		accounts.ForgetSessions(ctx, now),
		accounts.OpenSession(ctx, member.ID, hashSecret(secret), now.Add(staff.SessionLifetime)),
	)
}

func (sessions StaffSessions) Authenticate(ctx context.Context, secret string) (staff.Member, error) {
	if secret == "" {
		return staff.Member{}, ErrStaffUnknown
	}
	return sessions.Work.Direct().Staff.FindBySession(ctx, hashSecret(secret), sessions.Clock.Now())
}

func (sessions StaffSessions) Close(ctx context.Context, secret string) error {
	return sessions.Work.Direct().Staff.CloseSession(ctx, hashSecret(secret))
}

// CreateAccount returns the generated password. It is not stored anywhere.
func (sessions StaffSessions) CreateAccount(ctx context.Context, username string, role staff.Role) (password string, err error) {
	member := staff.Member{ID: sessions.Identifiers.NewID(), Username: username, Role: role}
	if err := member.Check(); err != nil {
		return "", err
	}
	password = sessions.Identifiers.NewInviteCode()
	return password, sessions.Work.Direct().Staff.Insert(ctx, member, sessions.Passwords.Hash(password))
}

// EnsureAccount is for a developer's machine, where everybody may know the
// password. An account that exists is left as it is.
func (sessions StaffSessions) EnsureAccount(ctx context.Context, username, password string, role staff.Role) (isNew bool, err error) {
	member := staff.Member{ID: sessions.Identifiers.NewID(), Username: username, Role: role}
	if err := member.Check(); err != nil {
		return false, err
	}
	err = sessions.Work.Direct().Staff.Insert(ctx, member, sessions.Passwords.Hash(password))
	if errors.Is(err, ErrUsernameTaken) {
		return false, nil
	}
	return err == nil, err
}

const (
	actionSchedule = "show_scheduled"
	actionSell     = "ticket_sale_changed"
	actionCancel   = "show_cancelled"
	actionVoucher  = "voucher_created"
	actionRepay    = "ticket_repaid"

	farthestStart = 366 * 24 * time.Hour
)

// House is what the staff can do. Every change is written down in the same
// transaction, so nothing happens without a name next to it.
type House struct {
	Work        UnitOfWork
	Reader      HouseReader
	Library     ProgrammeLibrary
	Importer    ImportProgramme
	Changes     ChangeShow
	Identifiers IdentifierGenerator
	Clock       Clock
	// AcceptsCards is off where no payment gateway is connected.
	AcceptsCards bool
}

// SaleTerms are nil for a show that everybody may enter.
type SaleTerms struct {
	Points   int64
	VND      int64 // zero when only points are taken
	Capacity int
	IsOpen   bool
}

func (terms SaleTerms) saleOf(showID string) ticketing.Sale {
	return ticketing.Sale{ShowID: showID, Points: terms.Points, VND: terms.VND, Capacity: terms.Capacity, IsOpen: terms.IsOpen}
}

func (terms SaleTerms) details() map[string]any {
	details := map[string]any{"pricePoints": terms.Points, "capacity": terms.Capacity, "isOpen": terms.IsOpen}
	if terms.VND > 0 {
		details["priceVnd"] = terms.VND
	}
	return details
}

// Schedule puts a programme on the calendar. The sale starts in the same
// transaction: there is no moment in which the show exists and is free.
func (house House) Schedule(ctx context.Context, member staff.Member, programmeKey string, startsAt time.Time, terms *SaleTerms) (show.Timeline, error) {
	now := house.Clock.Now()
	if !startsAt.After(now) || startsAt.After(now.Add(farthestStart)) {
		return show.Timeline{}, ErrInvalidStart
	}
	plan, err := house.Library.Find(ctx, programmeKey)
	if err != nil {
		return show.Timeline{}, err
	}
	if plan.Mode != show.ModeOnce {
		return show.Timeline{}, ErrProgrammeNotFound
	}
	plan.StartsAt = startsAt
	return house.Importer.Execute(ctx, plan, func(ctx context.Context, stores Stores, timeline show.Timeline) error {
		details := map[string]any{"title": timeline.Title, "startsAtMilliseconds": startsAt.UnixMilli()}
		if err := writeDown(ctx, stores, house.Clock.Now(), member, actionSchedule, timeline.ShowID, details); err != nil || terms == nil {
			return err
		}
		return house.sell(ctx, stores, member, timeline, *terms)
	})
}

func (house House) Sell(ctx context.Context, member staff.Member, showID string, terms SaleTerms) error {
	return house.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		timeline, err := stores.Shows.Find(ctx, showID)
		if err != nil {
			return err
		}
		if timeline.IsOver(house.Clock.Now()) {
			return ErrShowOver
		}
		if _, err := stores.Tickets.FindSale(ctx, showID); errors.Is(err, ticketing.ErrNoSale) {
			err = ticketing.CheckBeginning(timeline, house.Clock.Now())
			if err != nil {
				return err
			}
		} else if err != nil {
			return err
		}
		return house.sell(ctx, stores, member, timeline, terms)
	})
}

func (house House) sell(ctx context.Context, stores Stores, member staff.Member, timeline show.Timeline, terms SaleTerms) error {
	sale := terms.saleOf(timeline.ShowID)
	if err := sale.Check(); err != nil {
		return err
	}
	if sale.VND > 0 && !house.AcceptsCards {
		return ticketing.ErrCardNotAccepted
	}
	songs, err := stores.Shows.ListRequestable(ctx, timeline.ShowID)
	if err != nil {
		return err
	}
	requestable := make([]show.Performance, len(songs))
	for index, song := range songs {
		requestable[index] = song.Performance
	}
	if encore, err := stores.Shows.FindEncore(ctx, timeline.ShowID); err == nil {
		requestable = append(requestable, encore.Performance)
	} else if !errors.Is(err, show.ErrNoEncore) {
		return err
	}
	if err := ticketing.CheckSellable(timeline, requestable); err != nil {
		return err
	}
	if err := stores.Tickets.PutSale(ctx, sale); err != nil {
		return err
	}
	return writeDown(ctx, stores, house.Clock.Now(), member, actionSell, timeline.ShowID, terms.details())
}

// Cancel only closes the show. The Sweeper gives the points back afterwards,
// however many tickets were sold.
func (house House) Cancel(ctx context.Context, member staff.Member, showID string) (show.Timeline, error) {
	return house.Changes.Cancel(ctx, showID, func(ctx context.Context, stores Stores, timeline show.Timeline) error {
		return writeDown(ctx, stores, house.Clock.Now(), member, actionCancel, showID, map[string]any{"title": timeline.Title})
	})
}

func (house House) FailedRefunds(ctx context.Context) ([]FailedRefund, error) {
	return house.Work.Direct().Tickets.ListFailedRefunds(ctx)
}

// Repay writes down who returned the money of a ticket by hand.
func (house House) Repay(ctx context.Context, member staff.Member, orderID string) error {
	return house.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		order, err := stores.Tickets.LockOrder(ctx, orderID)
		if err != nil {
			return err
		}
		step, err := order.Repay(house.Clock.Now())
		if err != nil {
			return err
		}
		if err := stores.Tickets.SaveOrder(ctx, step.Order); err != nil {
			return err
		}
		return writeDown(ctx, stores, house.Clock.Now(), member, actionRepay, order.ShowID, map[string]any{"orderId": orderID, "priceVnd": order.VND})
	})
}

func (house House) CreateVoucher(ctx context.Context, member staff.Member, amount int64, maximumUses int, expiresAt time.Time) (points.Voucher, error) {
	voucher := points.Voucher{Code: house.Identifiers.NewVoucherCode(), Points: amount, MaximumUses: maximumUses, ExpiresAt: expiresAt}
	if err := voucher.Check(house.Clock.Now()); err != nil {
		return points.Voucher{}, err
	}
	err := house.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Points.InsertVoucher(ctx, voucher); err != nil {
			return err
		}
		return writeDown(ctx, stores, house.Clock.Now(), member, actionVoucher, voucher.Hint(), map[string]any{"points": amount, "maximumUses": maximumUses})
	})
	return voucher, err
}

func (house House) Shows(ctx context.Context) ([]HouseShow, error) {
	return house.Reader.ListHouse(ctx)
}

func (house House) Vouchers(ctx context.Context) ([]points.Voucher, error) {
	return house.Work.Direct().Points.ListVouchers(ctx)
}

func (house House) Actions(ctx context.Context) ([]StaffAction, error) {
	return house.Work.Direct().Staff.ListActions(ctx)
}

type PlannedEvening struct {
	Key      string
	Timeline show.Timeline
	// Objection says why no tickets can be sold for it, or is nil.
	Objection  error
	IsComposed bool
}

// Programmes lists what can be scheduled. Always-open rooms are left out: they
// have no starting time to choose.
func (house House) Programmes(ctx context.Context) ([]PlannedEvening, error) {
	entries, err := house.Library.List(ctx)
	if err != nil {
		return nil, err
	}
	evenings := []PlannedEvening{}
	for _, entry := range entries {
		if entry.Plan.Mode != show.ModeOnce {
			continue
		}
		evening, err := programme.Compile(entry.Plan, house.Identifiers.NewID)
		if err != nil {
			return nil, err
		}
		evenings = append(evenings, PlannedEvening{entry.Key, evening.Timeline, ticketing.CheckSellable(evening.Timeline, evening.Hidden()), entry.IsComposed})
	}
	return evenings, nil
}

func writeDown(ctx context.Context, stores Stores, now time.Time, member staff.Member, action, subject string, details map[string]any) error {
	return stores.Staff.RecordAction(ctx, member.ID, StaffAction{Action: action, Subject: subject, Details: details, CreatedAt: now})
}
