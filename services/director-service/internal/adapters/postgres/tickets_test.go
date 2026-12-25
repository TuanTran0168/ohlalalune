package postgres

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

func office() application.BoxOffice {
	return application.BoxOffice{Work: work(), Shows: work().Direct().Shows, Sales: work().Sales(), Limiter: allowAll{}, Clock: system.Clock{}, AcceptsCards: true}
}

func newManager(t *testing.T) staff.Member {
	t.Helper()
	member := staff.Member{ID: identifiers.NewID(), Username: "manager-" + strings.ToLower(identifiers.NewVoucherCode()), Role: staff.RoleManager}
	if err := work().Direct().Staff.Insert(t.Context(), member, "hash"); err != nil {
		t.Fatal(err)
	}
	return member
}

func house() application.House {
	return application.House{
		Work: work(), Reader: House{pool}, Changes: application.ChangeShow{Work: work(), Clock: system.Clock{}},
		Identifiers: identifiers, Clock: system.Clock{}, AcceptsCards: true,
	}
}

func newTicketedShow(t *testing.T, points int64, capacity int) (string, staff.Member) {
	t.Helper()
	timeline, _ := newShow(t, show.ModeOnce)
	manager := newManager(t)
	if err := house().Sell(t.Context(), manager, timeline.ShowID, application.SaleTerms{Points: points, Capacity: capacity, IsOpen: true}); err != nil {
		t.Fatal(err)
	}
	return timeline.ShowID, manager
}

func buy(t *testing.T, visitor guest.Guest, showID string, points int64) (ticketing.Order, error) {
	t.Helper()
	return office().Buy(t.Context(), visitor, identifiers.NewID(), showID, ticketing.Price{Method: ticketing.MethodPoints, Amount: points})
}

func TestAGuestSeesTheirOwnTicketsOnly(t *testing.T) {
	first, manager := newTicketedShow(t, 5, 2)
	second, _ := newTicketedShow(t, 5, 2)
	visitor, other := newGuest(t, "visitor"), newGuest(t, "other")
	for _, showID := range []string{first, second} {
		order, err := buy(t, visitor, showID, 5)
		if err != nil {
			t.Fatal(err)
		}
		answer(t, order, application.WalletCharge, true, 1)
	}
	if _, err := buy(t, other, first, 5); err != nil {
		t.Fatal(err)
	}
	tickets := func(visitor guest.Guest) []string {
		t.Helper()
		showIDs, err := work().Direct().Tickets.ListTickets(t.Context(), visitor.ID)
		if err != nil {
			t.Fatal(err)
		}
		slices.Sort(showIDs)
		return showIDs
	}
	both := []string{first, second}
	slices.Sort(both)
	if got := tickets(visitor); !slices.Equal(got, both) {
		t.Errorf("%v", got)
	}
	if got := tickets(other); len(got) != 0 {
		t.Errorf("a ticket that is not paid is listed: %v", got)
	}
	if _, err := house().Cancel(t.Context(), manager, first); err != nil {
		t.Fatal(err)
	}
	if got := tickets(visitor); !slices.Equal(got, []string{second}) {
		t.Errorf("after the cancellation: %v", got)
	}
}

func TestNobodyPaysForAnEveningThatIsOverByThen(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	if err := house().Sell(t.Context(), newManager(t), timeline.ShowID, application.SaleTerms{Points: 5, VND: 50_000, Capacity: 5, IsOpen: true}); err != nil {
		t.Fatal(err)
	}
	office := office()
	office.Clock = stubClock{timeline.EndsAt().Add(-5 * time.Minute)}
	order := func(method ticketing.Method, amount int64) error {
		_, err := office.Buy(t.Context(), newGuest(t, "late"), identifiers.NewID(), timeline.ShowID, ticketing.Price{Method: method, Amount: amount})
		return err
	}
	if err := order(ticketing.MethodCard, 50_000); !errors.Is(err, application.ErrShowOver) {
		t.Errorf("with a card: %v", err)
	}
	if err := order(ticketing.MethodPoints, 5); err != nil {
		t.Errorf("with points, which take a second: %v", err)
	}
}

func answer(t *testing.T, order ticketing.Order, kind application.WalletCommandKind, isApplied bool, revision int64) {
	t.Helper()
	if err := office().Settle(t.Context(), application.WalletAnswer{
		WalletCommand: application.WalletCommand{ID: string(kind) + ":" + order.ID, GuestID: order.GuestID, Kind: kind, Points: order.Points, ReferenceID: order.ID},
		IsApplied:     isApplied, Balance: 10 * revision, Revision: revision,
	}); err != nil {
		t.Fatal(err)
	}
}

func countCommands(t *testing.T, showID string, kind string) (count int) {
	t.Helper()
	if err := pool.QueryRow(t.Context(),
		`SELECT count(*) FROM outbox_messages JOIN ticket_orders ON payload->'data'->>'referenceId' = ticket_orders.id::text WHERE show_id = $1 AND payload->'data'->>'kind' = $2`,
		showID, kind).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

func TestTwoHundredPeopleWantTwentyTickets(t *testing.T) {
	const people, tickets = 200, 20
	showID, _ := newTicketedShow(t, 50, tickets)
	guests := make([]guest.Guest, people)
	for index := range guests {
		guests[index] = newGuest(t, fmt.Sprintf("guest %d", index))
	}
	var waitGroup sync.WaitGroup
	var bought, refused atomic.Int32
	for _, visitor := range guests {
		for range 2 { // everybody presses twice, in two windows
			waitGroup.Go(func() {
				switch _, err := buy(t, visitor, showID, 50); {
				case err == nil:
					bought.Add(1)
				case errors.Is(err, ticketing.ErrSoldOut), errors.Is(err, ticketing.ErrAlreadyOrdered):
					refused.Add(1)
				default:
					t.Error(err)
				}
			})
		}
	}
	waitGroup.Wait()
	sale, err := work().Sales().FindSale(t.Context(), showID)
	if err != nil || bought.Load() != tickets || sale.Held != tickets || refused.Load() != 2*people-tickets {
		t.Errorf("sold %d, refused %d, held %d, %v", bought.Load(), refused.Load(), sale.Held, err)
	}
	if charges := countCommands(t, showID, "charge"); charges != tickets {
		t.Errorf("%d charges were sent for %d tickets", charges, tickets)
	}
}

// Buying, answers, expiry and cancelling all touch the same rows. In the wrong
// order they would wait for each other forever.
func TestEverythingAtOnceNeitherBlocksNorMiscounts(t *testing.T) {
	const people = 60
	showID, manager := newTicketedShow(t, 5, people)
	var waitGroup sync.WaitGroup
	for index := range people {
		visitor := newGuest(t, "guest")
		waitGroup.Go(func() {
			order, err := buy(t, visitor, showID, 5)
			if errors.Is(err, application.ErrShowOver) {
				return // the show was cancelled first
			}
			if err != nil {
				t.Error(err)
				return
			}
			answer(t, order, application.WalletCharge, index%5 != 0, 1)
			if index%3 == 0 {
				_, _ = office().Return(t.Context(), visitor, order.ID)
			}
		})
	}
	waitGroup.Go(func() {
		time.Sleep(20 * time.Millisecond)
		if _, err := house().Cancel(t.Context(), manager, showID); err != nil {
			t.Error(err)
		}
	})
	waitGroup.Wait()
	sweeper := application.Sweeper{Office: office()}
	for range 2 {
		waitGroup.Go(func() {
			if _, err := sweeper.Sweep(t.Context()); err != nil {
				t.Error(err)
			}
		})
	}
	waitGroup.Wait()
	var held, holding, paidUnreturned int
	if err := pool.QueryRow(t.Context(),
		`SELECT held, (SELECT count(*) FROM ticket_orders WHERE show_id = $1 AND status IN ('awaiting_payment', 'issued')),
		        (SELECT count(*) FROM ticket_orders WHERE show_id = $1 AND status = 'issued')
		 FROM ticket_sales WHERE show_id = $1`, showID).Scan(&held, &holding, &paidUnreturned); err != nil {
		t.Fatal(err)
	}
	if held != 0 || holding != 0 || paidUnreturned != 0 {
		t.Errorf("held %d, holding %d, still issued %d", held, holding, paidUnreturned)
	}
	var refunding int
	_ = pool.QueryRow(t.Context(), `SELECT count(*) FROM ticket_orders WHERE show_id = $1 AND status = 'refunding'`, showID).Scan(&refunding)
	if refunds := countCommands(t, showID, "refund"); refunds != refunding || refunds == 0 {
		t.Errorf("%d orders are refunding with %d commands", refunding, refunds)
	}
}

func TestAnOrderThroughTheDatabase(t *testing.T) {
	showID, manager := newTicketedShow(t, 50, 2)
	visitor := newGuest(t, "Lan")
	door := application.Door{Work: work(), Sales: work().Sales(), Clock: system.Clock{}}
	if err := door.Enter(t.Context(), showID, visitor.ID); !errors.Is(err, ticketing.ErrTicketRequired) {
		t.Errorf("without a ticket: %v", err)
	}
	if _, err := buy(t, visitor, showID, 49); !errors.Is(err, ticketing.ErrPriceChanged) {
		t.Errorf("another price: %v", err)
	}
	order, err := buy(t, visitor, showID, 50)
	if err != nil {
		t.Fatal(err)
	}
	if again, err := office().Buy(t.Context(), visitor, order.ID, showID, ticketing.Price{Method: ticketing.MethodPoints, Amount: 50}); err != nil || again.ID != order.ID {
		t.Errorf("the same order again: %+v, %v", again, err)
	}
	answer(t, order, application.WalletCharge, true, 2)
	if balance, err := work().Direct().Points.FindBalance(t.Context(), visitor.ID); err != nil || balance.Points != 20 {
		t.Errorf("%+v, %v", balance, err)
	}
	if err := work().Direct().Points.SaveBalance(t.Context(), visitor.ID, 999, 1); err != nil {
		t.Fatal(err)
	}
	if balance, _ := work().Direct().Points.FindBalance(t.Context(), visitor.ID); balance.Points != 20 {
		t.Error("an older balance replaced a newer one")
	}
	if err := house().Sell(t.Context(), manager, showID, application.SaleTerms{Points: 60, Capacity: 1, IsOpen: false}); err != nil {
		t.Errorf("one place is held, so one is enough: %v", err)
	}
	if err := door.Enter(t.Context(), showID, visitor.ID); err != nil {
		t.Errorf("a closed sale must not close the door: %v", err)
	}
	if _, err := office().Return(t.Context(), visitor, order.ID); !errors.Is(err, ticketing.ErrTicketTorn) {
		t.Errorf("a torn ticket: %v", err)
	}
	shows, err := house().Shows(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range shows {
		if item.Timeline.ShowID == showID && (item.Sale == nil || item.Sale.Held != 1 || item.Issued != 1 || item.Admitted != 1) {
			t.Errorf("the staff sees %+v", item)
		}
	}
}

func TestAReturnedTicketGivesUpTheChair(t *testing.T) {
	showID, _ := newTicketedShow(t, 50, 2)
	visitor := newGuest(t, "Lan")
	order, err := buy(t, visitor, showID, 50)
	if err != nil {
		t.Fatal(err)
	}
	answer(t, order, application.WalletCharge, true, 1)
	stores := work().Direct()
	table, err := stores.Tables.Create(t.Context(), seating.Table{
		ID: identifiers.NewID(), ShowID: showID, Position: seating.PositionMiddle, AreaID: "area", InviteCode: identifiers.NewInviteCode(),
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := stores.Tables.AddSeat(t.Context(), table, 1, visitor.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := office().Return(t.Context(), visitor, order.ID); err != nil {
		t.Fatal(err)
	}
	if tableID, err := stores.Tables.SeatedAt(t.Context(), showID, visitor.ID); err != nil || tableID != "" {
		t.Errorf("still at table %q, %v", tableID, err)
	}
}

func TestARefusedPlaceSaysWhy(t *testing.T) {
	showID, manager := newTicketedShow(t, 50, 1)
	old := ticketing.Price{Method: ticketing.MethodPoints, Amount: 50}
	tickets := work().Direct().Tickets
	if err := house().Sell(t.Context(), manager, showID, application.SaleTerms{Points: 60, Capacity: 1, IsOpen: true}); err != nil {
		t.Fatal(err)
	}
	if err := tickets.HoldPlace(t.Context(), showID, old); !errors.Is(err, ticketing.ErrPriceChanged) {
		t.Errorf("another price: %v", err)
	}
	if err := house().Sell(t.Context(), manager, showID, application.SaleTerms{Points: 50, Capacity: 1}); err != nil {
		t.Fatal(err)
	}
	if err := tickets.HoldPlace(t.Context(), showID, old); !errors.Is(err, ticketing.ErrSaleClosed) {
		t.Errorf("closed: %v", err)
	}
}

func TestSomebodyWithATicketIsNotForgotten(t *testing.T) {
	showID, _ := newTicketedShow(t, 50, 1)
	visitor := newGuest(t, "Lan")
	lastSeen := time.Now().AddDate(-10, 0, 0)
	if err := work().Direct().Guests.MarkSeen(t.Context(), visitor.ID, lastSeen); err != nil {
		t.Fatal(err)
	}
	order, err := buy(t, visitor, showID, 50)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := work().Direct().Guests.Forget(t.Context(), lastSeen.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := office().FindOrder(t.Context(), visitor, order.ID); err != nil {
		t.Errorf("the ticket is gone: %v", err)
	}
}

func TestCapacityCannotGoBelowWhatIsTaken(t *testing.T) {
	showID, manager := newTicketedShow(t, 5, 3)
	for range 2 {
		if _, err := buy(t, newGuest(t, "guest"), showID, 5); err != nil {
			t.Fatal(err)
		}
	}
	err := house().Sell(t.Context(), manager, showID, application.SaleTerms{Points: 5, Capacity: 1, IsOpen: true})
	if !errors.Is(err, ticketing.ErrCapacityTooSmall) {
		t.Errorf("got %v", err)
	}
}

func TestAnAnswerForSomebodyForgottenIsNoProblem(t *testing.T) {
	order := ticketing.Order{ID: identifiers.NewID(), GuestID: identifiers.NewID(), Points: 5}
	answer(t, order, application.WalletCharge, true, 1)
	order.ID = "smoke"
	answer(t, order, application.WalletRefund, true, 2)
}

func TestGiftsAreGivenOnce(t *testing.T) {
	points := application.Points{Work: work(), Limiter: allowAll{}, Clock: system.Clock{}}
	manager := newManager(t)
	voucher, err := house().CreateVoucher(t.Context(), manager, 25, 3, time.Now().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	visitor := newGuest(t, "Lan")
	var waitGroup sync.WaitGroup
	var redeemed atomic.Int32
	for range 5 {
		waitGroup.Go(func() {
			if err := points.Welcome(t.Context(), visitor); err != nil {
				t.Error(err)
			}
			if _, err := points.Redeem(t.Context(), visitor, strings.ToLower(voucher.Code[:5]+"-"+voucher.Code[5:]), ""); err == nil {
				redeemed.Add(1)
			} else if !errors.Is(err, application.ErrVoucherUsed) {
				t.Error(err)
			}
		})
	}
	waitGroup.Wait()
	var gifts int
	_ = pool.QueryRow(t.Context(), `SELECT count(*) FROM outbox_messages WHERE message_key = $1 AND payload->'data'->>'kind' = 'gift'`, visitor.ID).Scan(&gifts)
	if redeemed.Load() != 1 || gifts != 2 {
		t.Errorf("redeemed %d times, %d gifts sent", redeemed.Load(), gifts)
	}
	var used atomic.Int32
	for range 5 {
		other := newGuest(t, "Huy")
		waitGroup.Go(func() {
			if _, err := points.Redeem(t.Context(), other, voucher.Code, ""); err == nil {
				used.Add(1)
			} else if !errors.Is(err, application.ErrVoucherInvalid) {
				t.Error(err)
			}
		})
	}
	waitGroup.Wait()
	if used.Load() != 2 {
		t.Errorf("a voucher for three was used by %d", used.Load()+1)
	}
}

func TestStaffAccountsAndTheirActions(t *testing.T) {
	member := newManager(t)
	accounts := work().Direct().Staff
	if err := accounts.Insert(t.Context(), staff.Member{ID: identifiers.NewID(), Username: member.Username, Role: staff.RoleUsher}, "hash"); !errors.Is(err, application.ErrUsernameTaken) {
		t.Errorf("the same name twice: %v", err)
	}
	now, token := time.Now(), []byte(member.ID)
	if err := accounts.OpenSession(t.Context(), member.ID, token, now.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if found, err := accounts.FindBySession(t.Context(), token, now); err != nil || found != member {
		t.Errorf("%+v, %v", found, err)
	}
	if _, err := accounts.FindBySession(t.Context(), token, now.Add(2*time.Hour)); !errors.Is(err, application.ErrStaffUnknown) {
		t.Errorf("an old session: %v", err)
	}
	if _, err := pool.Exec(t.Context(), `UPDATE staff_accounts SET is_active = false WHERE id = $1`, member.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := accounts.FindBySession(t.Context(), token, now); !errors.Is(err, application.ErrStaffUnknown) {
		t.Errorf("a closed account: %v", err)
	}
	_, _ = newTicketedShow(t, 5, 5)
	if actions, err := accounts.ListActions(context.Background()); err != nil || len(actions) == 0 || actions[0].Action != "ticket_sale_changed" {
		t.Errorf("%+v, %v", actions, err)
	}
	if _, err := pool.Exec(t.Context(), `DELETE FROM staff_actions`); err == nil {
		t.Error("the record of what the staff did can be removed")
	}
}

func TestACardOrderInTheDatabase(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	showID, manager, visitor := timeline.ShowID, newManager(t), newGuest(t, "Lan")
	terms := application.SaleTerms{Points: 50, VND: 120_000, Capacity: 1, IsOpen: true}
	if err := house().Sell(t.Context(), manager, showID, terms); err != nil {
		t.Fatal(err)
	}
	card := ticketing.Price{Method: ticketing.MethodCard, Amount: 130_000}
	if _, err := office().Buy(t.Context(), visitor, identifiers.NewID(), showID, card); !errors.Is(err, ticketing.ErrPriceChanged) {
		t.Errorf("another price: %v", err)
	}
	if err := work().Direct().Tickets.HoldPlace(t.Context(), showID, card); !errors.Is(err, ticketing.ErrPriceChanged) {
		t.Errorf("another price in the row: %v", err)
	}
	card.Amount = 120_000
	order, err := office().Buy(t.Context(), visitor, identifiers.NewID(), showID, card)
	if err != nil {
		t.Fatal(err)
	}
	hear := func(status application.PaymentStatus) ticketing.Order {
		t.Helper()
		if err := office().SettlePayment(t.Context(), application.PaymentAnswer{PaymentID: order.ID, Status: status, PayURL: "https://pay.example"}); err != nil {
			t.Fatal(err)
		}
		found, err := office().FindOrder(t.Context(), visitor, order.ID)
		if err != nil {
			t.Fatal(err)
		}
		return found
	}
	if found := hear(application.PaymentIsOpen); found.PayURL != "https://pay.example" || found.VND != 120_000 || found.Method != ticketing.MethodCard {
		t.Errorf("%+v", found)
	}
	hear(application.PaymentIsPaid)
	if _, err := office().Return(t.Context(), visitor, order.ID); err != nil {
		t.Fatal(err)
	}
	hear(application.PaymentIsRefunded)
	hear(application.PaymentRefundFailed)

	var asked string
	if err := pool.QueryRow(t.Context(),
		`SELECT string_agg(payload->'data'->>'kind', ' ' ORDER BY id) FROM outbox_messages WHERE message_key = $1`, order.ID).Scan(&asked); err != nil || asked != "open refund" {
		t.Errorf("asked for %q, %v", asked, err)
	}
	failed, err := house().FailedRefunds(t.Context())
	if err != nil || len(failed) != 1 || failed[0].Order.ID != order.ID || failed[0].ShowTitle != timeline.Title {
		t.Fatalf("%+v, %v", failed, err)
	}
	if err := house().Repay(t.Context(), manager, order.ID); err != nil {
		t.Fatal(err)
	}
	if failed, err := house().FailedRefunds(t.Context()); err != nil || len(failed) != 0 {
		t.Errorf("%+v, %v", failed, err)
	}
	shows, err := house().Shows(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range shows {
		if item.Timeline.ShowID == showID && (item.Sale.VND != 120_000 || item.Sale.Held != 0 || item.RefundFailed != 0) {
			t.Errorf("%+v", item)
		}
	}
}
