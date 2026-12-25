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

var (
	ErrVoucherInvalid    = errors.New("the voucher does not exist, has ended or is used up")
	ErrVoucherUsed       = errors.New("this guest already used the voucher")
	ErrProgrammeNotFound = errors.New("the programme does not exist")
	ErrInvalidStart      = errors.New("the show must start in the future and within a year")
	ErrWrongLogin        = errors.New("the user name or the password is wrong")
	ErrStaffUnknown      = errors.New("this needs a staff session")
	ErrNotPermitted      = errors.New("the role of this account does not allow this")
	ErrUsernameTaken     = errors.New("this user name exists already")
)

type TicketStore interface {
	// FindSale returns ticketing.ErrNoSale for a show that is free.
	FindSale(ctx context.Context, showID string) (ticketing.Sale, error)
	// PutSale never changes the number of places held. It returns
	// ticketing.ErrCapacityTooSmall when more than the new capacity are.
	PutSale(ctx context.Context, sale ticketing.Sale) error
	// HoldPlace counts one more place if the sale is still what the guest agreed
	// to. Otherwise it returns the reason, like ticketing.Sale.Offer.
	HoldPlace(ctx context.Context, showID string, agreed ticketing.Price) error
	FreePlace(ctx context.Context, showID string) error

	// InsertOrder returns ticketing.ErrAlreadyOrdered when the guest has a
	// ticket, or the order exists.
	InsertOrder(ctx context.Context, order ticketing.Order) error
	FindOrder(ctx context.Context, orderID string) (ticketing.Order, error)
	// FindCurrentOrder returns the newest order of a guest for a show.
	FindCurrentOrder(ctx context.Context, showID, guestID string) (order ticketing.Order, exists bool, err error)
	// ListTickets returns the shows a guest has a ticket for, the next one first.
	// Shows that were finished or cancelled are not among them.
	ListTickets(ctx context.Context, guestID string) (showIDs []string, err error)
	// LockOrder holds the order until the transaction ends.
	LockOrder(ctx context.Context, orderID string) (ticketing.Order, error)
	SaveOrder(ctx context.Context, order ticketing.Order) error
	// TearTicket marks an issued ticket as used, once, and reports whether there is one.
	TearTicket(ctx context.Context, showID, guestID string, now time.Time) (hasTicket bool, err error)

	ListUnpaid(ctx context.Context, method ticketing.Method, since time.Time, limit int) ([]string, error)
	ListOfCancelledShows(ctx context.Context, limit int) ([]string, error)
	ListUnansweredRefunds(ctx context.Context, method ticketing.Method, since time.Time, limit int) ([]string, error)
	// ListFailedRefunds returns what the staff has to pay back by hand, the oldest first.
	ListFailedRefunds(ctx context.Context) ([]FailedRefund, error)
}

type FailedRefund struct {
	Order     ticketing.Order
	ShowTitle string
}

type Balance struct {
	Points         int64
	HasWelcomeGift bool
}

type PointStore interface {
	FindBalance(ctx context.Context, guestID string) (Balance, error)
	// SaveBalance ignores a balance older than the one that is known, and guests
	// who no longer exist.
	SaveBalance(ctx context.Context, guestID string, balance, revision int64) error
	// RecordGift reports false when the guest already had a gift from this source.
	RecordGift(ctx context.Context, guestID, source string, now time.Time) (isNew bool, err error)
	InsertVoucher(ctx context.Context, voucher points.Voucher) error
	// UseVoucher takes one use and returns the points, or ErrVoucherInvalid.
	UseVoucher(ctx context.Context, code string, now time.Time) (given int64, err error)
	ListVouchers(ctx context.Context) ([]points.Voucher, error)
}

type WalletCommandKind string

const (
	WalletCharge WalletCommandKind = "charge"
	WalletRefund WalletCommandKind = "refund"
	WalletGift   WalletCommandKind = "gift"
)

// WalletCommand always has the same ID for the same purpose, so sending it
// again is harmless.
type WalletCommand struct {
	ID          string
	GuestID     string
	Kind        WalletCommandKind
	Points      int64
	ReferenceID string
	ExpiresAt   time.Time // zero when the command is always welcome
}

// WalletAnswer is what the wallet did with a command.
type WalletAnswer struct {
	WalletCommand
	IsApplied bool
	Balance   int64
	Revision  int64
}

// WalletCommander writes to the outbox: a command leaves only together with the
// change that asks for it.
type WalletCommander interface {
	Command(ctx context.Context, command WalletCommand) error
}

type PaymentCommandKind string

const (
	PaymentOpen   PaymentCommandKind = "open"
	PaymentCancel PaymentCommandKind = "cancel"
	PaymentRefund PaymentCommandKind = "refund"
)

// PaymentCommand is about money from a card. A payment has the identifier of its
// order, so there can only be one.
type PaymentCommand struct {
	PaymentID string
	Kind      PaymentCommandKind
	// The rest is only for PaymentOpen.
	VND         int64
	Description string
	ReturnPath  string
	ExpiresAt   time.Time
}

type PaymentStatus string

const (
	PaymentIsOpen       PaymentStatus = "open"
	PaymentIsPaid       PaymentStatus = "paid"
	PaymentIsClosed     PaymentStatus = "closed"
	PaymentIsRefunded   PaymentStatus = "refunded"
	PaymentRefundFailed PaymentStatus = "refund_failed"
)

type PaymentAnswer struct {
	PaymentID string
	Status    PaymentStatus
	PayURL    string // only when it is open
	IsTooLate bool   // only when it is closed
}

// PaymentCommander writes to the outbox, like WalletCommander.
type PaymentCommander interface {
	CommandPayment(ctx context.Context, command PaymentCommand) error
}

// SaleReader serves what every guest asks. It may be a second out of date.
type SaleReader interface {
	FindSale(ctx context.Context, showID string) (ticketing.Sale, error)
	// ListSales returns the sales of all scheduled shows.
	ListSales(ctx context.Context) (map[string]ticketing.Sale, error)
}

type StaffAction struct {
	Username  string
	Action    string
	Subject   string
	Details   map[string]any
	CreatedAt time.Time
}

type StaffStore interface {
	Insert(ctx context.Context, member staff.Member, passwordHash string) error
	// FindByUsername returns ErrStaffUnknown for an unknown or closed account.
	FindByUsername(ctx context.Context, username string) (member staff.Member, passwordHash string, err error)
	OpenSession(ctx context.Context, staffID string, tokenHash []byte, expiresAt time.Time) error
	FindBySession(ctx context.Context, tokenHash []byte, now time.Time) (staff.Member, error)
	CloseSession(ctx context.Context, tokenHash []byte) error
	ForgetSessions(ctx context.Context, expiredBefore time.Time) error
	RecordAction(ctx context.Context, staffID string, action StaffAction) error
	ListActions(ctx context.Context) ([]StaffAction, error)
}

// HouseShow is one line of the list the staff works with.
type HouseShow struct {
	Timeline  show.Timeline
	Sale      *ticketing.Sale
	Awaiting  int
	Issued    int
	Admitted  int
	Refunding int
	// RefundFailed orders wait for somebody of the staff.
	RefundFailed int
	// HasHiddenVideo is about YouTube videos that are not in the running order:
	// songs that can be requested, and the encore.
	HasHiddenVideo bool
}

type HouseReader interface {
	ListHouse(ctx context.Context) ([]HouseShow, error)
}

type PasswordHasher interface {
	Hash(password string) string
	// Matches takes as long for an empty hash as for a real one, so that an
	// unknown user name cannot be told from a wrong password.
	Matches(password, hash string) bool
}

type ProgrammeEntry struct {
	Key  string
	Plan programme.Programme
	// IsComposed is true for what the staff put together and may remove.
	IsComposed bool
}

type ProgrammeLibrary interface {
	List(ctx context.Context) ([]ProgrammeEntry, error)
	// Find returns ErrProgrammeNotFound for a key that List does not name.
	Find(ctx context.Context, key string) (programme.Programme, error)
}
