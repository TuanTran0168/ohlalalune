package application

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

// boxMemory adds a sale, orders and a wallet that answers when it is told to.
type boxMemory struct {
	*memory
	sale     ticketing.Sale
	orders   map[string]ticketing.Order
	commands []WalletCommand
	payments []string
	balances map[string]int64
	recorded []string
}

func newBoxMemory() *boxMemory {
	timeline := evening()
	store := newMemory(timeline)
	store.now = startsAt.Add(-time.Hour)
	return &boxMemory{
		memory: store, sale: ticketing.Sale{ShowID: "show", Points: 50, Capacity: 1, IsOpen: true},
		orders: map[string]ticketing.Order{}, balances: map[string]int64{},
	}
}

func (box *boxMemory) Direct() Stores {
	stores := box.memory.Direct()
	stores.Tickets, stores.Points, stores.Wallet, stores.Staff = memoryTickets{boxMemory: box}, memoryPoints{boxMemory: box}, box, memoryStaff{boxMemory: box}
	stores.Payments, stores.Notices = box, memoryNotices{}
	return stores
}

func (box *boxMemory) Run(ctx context.Context, work func(context.Context, Stores) error) error {
	held, commands, recorded := box.sale, len(box.commands), len(box.recorded)
	orders := map[string]ticketing.Order{}
	for id, order := range box.orders {
		orders[id] = order
	}
	err := work(ctx, box.Direct())
	if err != nil {
		box.sale, box.orders, box.commands, box.recorded = held, orders, box.commands[:commands], box.recorded[:recorded]
	}
	return err
}

type memoryNotices struct{ NoticeStore }

func (memoryNotices) ReadSwitches(context.Context) (notice.Switches, error) {
	return notice.Switches{}, nil
}

func (memoryNotices) Tell(context.Context, News, []string, time.Time) error { return nil }

func (box *boxMemory) Command(_ context.Context, command WalletCommand) error {
	box.commands = append(box.commands, command)
	return nil
}

func (box *boxMemory) CommandPayment(_ context.Context, command PaymentCommand) error {
	box.payments = append(box.payments, string(command.Kind)+":"+command.PaymentID)
	return nil
}

func (box *boxMemory) FindSale(_ context.Context, showID string) (ticketing.Sale, error) {
	if showID != box.sale.ShowID {
		return ticketing.Sale{}, ticketing.ErrNoSale
	}
	return box.sale, nil
}

func (box *boxMemory) ListSales(context.Context) (map[string]ticketing.Sale, error) {
	return map[string]ticketing.Sale{box.sale.ShowID: box.sale}, nil
}

type memoryTickets struct {
	TicketStore
	*boxMemory
}

func (tickets memoryTickets) FindSale(ctx context.Context, showID string) (ticketing.Sale, error) {
	return tickets.boxMemory.FindSale(ctx, showID)
}

func (tickets memoryTickets) PutSale(_ context.Context, sale ticketing.Sale) error {
	sale.Held = tickets.sale.Held
	tickets.sale = sale
	return nil
}

func (tickets memoryTickets) HoldPlace(context.Context, string, ticketing.Price) error {
	if tickets.sale.Remaining() == 0 {
		return ticketing.ErrSoldOut
	}
	tickets.sale.Held++
	return nil
}

func (tickets memoryTickets) FreePlace(context.Context, string) error {
	tickets.sale.Held--
	return nil
}

func (tickets memoryTickets) InsertOrder(_ context.Context, order ticketing.Order) error {
	tickets.orders[order.ID] = order
	return nil
}

func (tickets memoryTickets) FindOrder(_ context.Context, orderID string) (ticketing.Order, error) {
	order, exists := tickets.orders[orderID]
	if !exists {
		return order, ticketing.ErrOrderNotFound
	}
	return order, nil
}

func (tickets memoryTickets) LockOrder(ctx context.Context, orderID string) (ticketing.Order, error) {
	return tickets.FindOrder(ctx, orderID)
}

func (tickets memoryTickets) SaveOrder(_ context.Context, order ticketing.Order) error {
	tickets.orders[order.ID] = order
	return nil
}

func (tickets memoryTickets) FindCurrentOrder(_ context.Context, showID, guestID string) (ticketing.Order, bool, error) {
	for _, order := range tickets.orders {
		if order.ShowID == showID && order.GuestID == guestID && order.Status.HoldsPlace() {
			return order, true, nil
		}
	}
	return ticketing.Order{}, false, nil
}

func (tickets memoryTickets) TearTicket(ctx context.Context, showID, guestID string, now time.Time) (bool, error) {
	order, _, _ := tickets.FindCurrentOrder(ctx, showID, guestID)
	if order.Status != ticketing.StatusIssued {
		return false, nil
	}
	order.AdmittedAt = now
	return true, tickets.SaveOrder(ctx, order)
}

func (tickets memoryTickets) list(wanted func(ticketing.Order) bool) []string {
	var found []string
	for id, order := range tickets.orders {
		if wanted(order) {
			found = append(found, id)
		}
	}
	return found
}

func (tickets memoryTickets) ListUnpaid(_ context.Context, method ticketing.Method, since time.Time, _ int) ([]string, error) {
	return tickets.list(func(order ticketing.Order) bool {
		return order.Method == method && order.Status == ticketing.StatusAwaitingPayment && !order.ChangedAt.After(since)
	}), nil
}

func (tickets memoryTickets) ListOfCancelledShows(context.Context, int) ([]string, error) {
	return tickets.list(func(order ticketing.Order) bool {
		return order.Status.HoldsPlace() && tickets.shows[order.ShowID].Status == "cancelled"
	}), nil
}

func (tickets memoryTickets) ListUnansweredRefunds(_ context.Context, method ticketing.Method, since time.Time, _ int) ([]string, error) {
	return tickets.list(func(order ticketing.Order) bool {
		return order.Method == method && order.Status == ticketing.StatusRefunding && !order.ChangedAt.After(since)
	}), nil
}

type memoryPoints struct {
	PointStore
	*boxMemory
}

func (points memoryPoints) SaveBalance(_ context.Context, guestID string, balance, _ int64) error {
	points.balances[guestID] = balance
	return nil
}

type memoryStaff struct {
	StaffStore
	*boxMemory
}

func (store memoryStaff) RecordAction(_ context.Context, staffID string, action StaffAction) error {
	store.recorded = append(store.recorded, staffID+" "+action.Action)
	return nil
}

func (box *boxMemory) office() BoxOffice {
	return BoxOffice{Work: box, Shows: box.Direct().Shows, Sales: box, Limiter: alwaysAllow{}, Clock: box, AcceptsCards: true}
}

func (box *boxMemory) commandIDs() []string {
	ids := make([]string, len(box.commands))
	for index, command := range box.commands {
		ids[index] = command.ID
	}
	return ids
}

func (box *boxMemory) answer(t *testing.T, commandIndex int, isApplied bool) {
	t.Helper()
	if err := box.office().Settle(t.Context(), WalletAnswer{WalletCommand: box.commands[commandIndex], IsApplied: isApplied, Balance: 7}); err != nil {
		t.Fatal(err)
	}
}

func (box *boxMemory) sweep(t *testing.T) {
	t.Helper()
	if _, err := (Sweeper{Office: box.office(), Logger: quiet}).Sweep(t.Context()); err != nil {
		t.Fatal(err)
	}
}

var (
	lan = guest.Guest{ID: "lan"}
	huy = guest.Guest{ID: "huy"}
)

func (box *boxMemory) buy(t *testing.T, visitor guest.Guest, orderID string) error {
	t.Helper()
	_, err := box.office().Buy(t.Context(), visitor, orderID, "show", ticketing.Price{Method: ticketing.MethodPoints, Amount: 50})
	return err
}

func TestBuyingTheLastTicket(t *testing.T) {
	box := newBoxMemory()
	for range 2 { // the browser sent it twice
		if err := box.buy(t, lan, "one"); err != nil {
			t.Fatal(err)
		}
	}
	if box.sale.Held != 1 || !slices.Equal(box.commandIDs(), []string{"charge:one"}) {
		t.Fatalf("held %d, commands %v", box.sale.Held, box.commandIDs())
	}
	if err := box.buy(t, huy, "two"); !errors.Is(err, ticketing.ErrSoldOut) {
		t.Errorf("the second buyer: %v", err)
	}
	if _, err := box.office().FindOrder(t.Context(), huy, "one"); !errors.Is(err, ticketing.ErrOrderNotFound) {
		t.Errorf("somebody else's order: %v", err)
	}
	box.answer(t, 0, true)
	box.answer(t, 0, true)
	if order := box.orders["one"]; order.Status != ticketing.StatusIssued || box.sale.Held != 1 || box.balances["lan"] != 7 {
		t.Errorf("%+v, held %d, balances %v", order, box.sale.Held, box.balances)
	}
}

func TestTooFewPointsGivesThePlaceBack(t *testing.T) {
	box := newBoxMemory()
	_ = box.buy(t, lan, "one")
	box.answer(t, 0, false)
	if box.orders["one"].Status != ticketing.StatusDeclined || box.sale.Held != 0 {
		t.Fatalf("%+v, held %d", box.orders["one"], box.sale.Held)
	}
	if err := box.buy(t, huy, "two"); err != nil {
		t.Errorf("the place is free again: %v", err)
	}
}

// The step that matters most: the wallet was away, the place was given to
// somebody else, and then it says the points were taken.
func TestALatePaymentIsPaidBack(t *testing.T) {
	box := newBoxMemory()
	_ = box.buy(t, lan, "one")
	box.now = box.now.Add(ticketing.MethodPoints.PaymentLimit())
	box.sweep(t)
	if err := box.buy(t, huy, "two"); err != nil {
		t.Fatalf("an expired order must free the place: %v", err)
	}
	box.answer(t, 0, true)
	if box.orders["one"].Status != ticketing.StatusRefunding || box.sale.Held != 1 {
		t.Fatalf("%+v, held %d", box.orders["one"], box.sale.Held)
	}
	if want := []string{"charge:one", "charge:two", "refund:one"}; !slices.Equal(box.commandIDs(), want) {
		t.Fatalf("commands %v", box.commandIDs())
	}
	// The refund gets lost, and is asked for again under the same name.
	box.now = box.now.Add(ticketing.MethodPoints.RefundPatience())
	box.sweep(t)
	if last := box.commandIDs()[len(box.commands)-1]; last != "refund:one" {
		t.Fatalf("commands %v", box.commandIDs())
	}
	box.answer(t, 2, true)
	if box.orders["one"].Status != ticketing.StatusRefunded {
		t.Errorf("%+v", box.orders["one"])
	}
}

func TestACancelledShowPaysEverybodyBack(t *testing.T) {
	box := newBoxMemory()
	box.sale.Capacity = 2
	_ = box.buy(t, lan, "one")
	box.answer(t, 0, true)
	_ = box.buy(t, huy, "two")
	if err := (Door{Work: box, Sales: box, Clock: box}).Enter(t.Context(), "show", "lan"); err != nil {
		t.Fatal(err)
	}
	house := House{Work: box, Changes: ChangeShow{Work: box, Clock: box}, Clock: box}
	if _, err := house.Cancel(t.Context(), staff.Member{ID: "boss"}, "show"); err != nil {
		t.Fatal(err)
	}
	box.sweep(t)
	if box.orders["one"].Status != ticketing.StatusRefunding || box.orders["two"].Status != ticketing.StatusWithdrawn || box.sale.Held != 0 {
		t.Errorf("%v, held %d", box.orders, box.sale.Held)
	}
	if !slices.Equal(box.recorded, []string{"boss show_cancelled"}) {
		t.Errorf("recorded %v", box.recorded)
	}
}

func TestTheDoor(t *testing.T) {
	box := newBoxMemory()
	door := Door{Work: box, Sales: box, Clock: box}
	identify := func(guestID string, err error) Identify {
		return func(context.Context) (string, error) { return guestID, err }
	}
	if err := errors.Join(door.Enter(t.Context(), "free show", "lan"), door.CheckVisitor(t.Context(), "free show", nil)); err != nil {
		t.Errorf("a free show asks for nothing: %v", err)
	}
	_ = box.buy(t, lan, "one")
	for name, err := range map[string]error{
		"not paid yet": door.Enter(t.Context(), "show", "lan"),
		"no ticket":    door.Check(t.Context(), "show", "huy"),
		"no session":   door.CheckVisitor(t.Context(), "show", identify("", ErrGuestUnknown)),
	} {
		if !errors.Is(err, ticketing.ErrTicketRequired) {
			t.Errorf("%s: %v", name, err)
		}
	}
	box.answer(t, 0, true)
	if err := door.CheckVisitor(t.Context(), "show", identify("lan", nil)); err != nil || !box.orders["one"].AdmittedAt.IsZero() {
		t.Errorf("looking must not tear the ticket: %v", err)
	}
	if err := door.Enter(t.Context(), "show", "lan"); err != nil {
		t.Fatal(err)
	}
	if _, err := box.office().Return(t.Context(), lan, "one"); !errors.Is(err, ticketing.ErrTicketTorn) {
		t.Errorf("returning a torn ticket: %v", err)
	}
}

func TestSellingFollowsTheRules(t *testing.T) {
	box := newBoxMemory()
	house := House{Work: box, Clock: box}
	if err := house.Sell(t.Context(), staff.Member{ID: "boss"}, "show", SaleTerms{Points: 30, Capacity: 5, IsOpen: true}); err != nil {
		t.Fatal(err)
	}
	if box.sale.Points != 30 || !slices.Equal(box.recorded, []string{"boss ticket_sale_changed"}) {
		t.Errorf("%+v, recorded %v", box.sale, box.recorded)
	}
	if err := house.Sell(t.Context(), staff.Member{ID: "boss"}, "show", SaleTerms{Points: 0, Capacity: 5}); !errors.Is(err, ticketing.ErrInvalidSale) || len(box.recorded) != 1 {
		t.Errorf("%v, recorded %v", err, box.recorded)
	}
}

func (box *boxMemory) hear(t *testing.T, orderID string, status PaymentStatus) ticketing.Order {
	t.Helper()
	if err := box.office().SettlePayment(t.Context(), PaymentAnswer{PaymentID: orderID, Status: status, PayURL: "https://pay.example"}); err != nil {
		t.Fatal(err)
	}
	return box.orders[orderID]
}

var byCard = ticketing.Price{Method: ticketing.MethodCard, Amount: 120_000}

func TestACardWalksTheSameSteps(t *testing.T) {
	box := newBoxMemory()
	box.sale.VND = byCard.Amount
	if _, err := box.office().Buy(t.Context(), lan, "one", "show", byCard); err != nil {
		t.Fatal(err)
	}
	if order := box.hear(t, "one", PaymentIsOpen); order.PayURL == "" || order.Status != ticketing.StatusAwaitingPayment {
		t.Fatalf("%+v", order)
	}
	// The show is cancelled while the guest pays: the money comes, and goes back.
	house := House{Work: box, Changes: ChangeShow{Work: box, Clock: box}, Clock: box}
	if _, err := house.Cancel(t.Context(), staff.Member{ID: "boss"}, "show"); err != nil {
		t.Fatal(err)
	}
	box.sweep(t)
	box.hear(t, "one", PaymentIsPaid)
	if want := []string{"open:one", "cancel:one", "refund:one"}; !slices.Equal(box.payments, want) || box.sale.Held != 0 || len(box.commands) != 0 {
		t.Fatalf("payments %v, held %d, points %v", box.payments, box.sale.Held, box.commands)
	}
	if order := box.hear(t, "one", PaymentRefundFailed); order.Status != ticketing.StatusRefundFailed {
		t.Fatalf("%+v", order)
	}
	if err := house.Repay(t.Context(), staff.Member{ID: "boss"}, "one"); err != nil || box.orders["one"].Status != ticketing.StatusRepaid || !slices.Contains(box.recorded, "boss "+actionRepay) {
		t.Errorf("%v, %+v, %v", err, box.orders["one"], box.recorded)
	}
	if err := house.Repay(t.Context(), staff.Member{ID: "boss"}, "one"); !errors.Is(err, ticketing.ErrNothingToRepay) {
		t.Errorf("paid back twice: %v", err)
	}
}

func TestCardsAreRefusedWithoutAGateway(t *testing.T) {
	box := newBoxMemory()
	box.sale.VND = byCard.Amount
	office := box.office()
	office.AcceptsCards = false
	if _, err := office.Buy(t.Context(), lan, "one", "show", byCard); !errors.Is(err, ticketing.ErrCardNotAccepted) {
		t.Errorf("bought: %v", err)
	}
	if offer, err := office.Offer(t.Context(), lan, "show"); err != nil || offer.Sale.VND != 0 {
		t.Errorf("offered: %+v, %v", offer, err)
	}
	if err := (House{Work: box, Clock: box}).Sell(t.Context(), staff.Member{ID: "boss"}, "show", SaleTerms{Points: 5, VND: byCard.Amount, Capacity: 5}); !errors.Is(err, ticketing.ErrCardNotAccepted) {
		t.Errorf("put on sale: %v", err)
	}
}
