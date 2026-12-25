package postgres

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func notices(clock application.Clock) application.Notices {
	return application.Notices{Work: work(), Limiter: allowAll{}, Clock: clock}
}

func herald(now time.Time) application.Herald {
	return application.Herald{Work: work(), Clock: stubClock{now}, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
}

func kindsFor(t *testing.T, visitor guest.Guest, showID string) []notice.Kind {
	t.Helper()
	listed, err := notices(system.Clock{}).List(t.Context(), visitor)
	if err != nil {
		t.Fatal(err)
	}
	kinds := []notice.Kind{}
	for _, item := range listed {
		if item.ShowID == showID {
			kinds = append(kinds, item.Kind)
		}
	}
	slices.Sort(kinds)
	return kinds
}

func ask(t *testing.T, visitor guest.Guest, showID string, wish notice.Wish, now time.Time) {
	t.Helper()
	if err := notices(stubClock{now}).Ask(t.Context(), visitor, application.ShowWish{ShowID: showID, Wish: wish}); err != nil {
		t.Fatal(err)
	}
}

func TestEverybodyWhoAskedIsRemindedOnce(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	early, late, silent := newGuest(t, "early"), newGuest(t, "late"), newGuest(t, "silent")
	ask(t, early, timeline.ShowID, notice.WishReminder, timeline.StartsAt.Add(-24*time.Hour))
	ask(t, late, timeline.ShowID, notice.WishReminder, timeline.StartsAt.Add(-time.Hour))

	if err := herald(timeline.StartsAt.Add(-3 * time.Hour)).Announce(t.Context()); err != nil {
		t.Fatal(err)
	}
	if kinds := kindsFor(t, early, timeline.ShowID); len(kinds) != 0 {
		t.Fatalf("too early for %v", kinds)
	}
	var waitGroup sync.WaitGroup
	for range 4 { // as many instances, each finding the same guests
		waitGroup.Go(func() {
			if err := herald(timeline.StartsAt.Add(-time.Minute)).Announce(t.Context()); err != nil {
				t.Error(err)
			}
		})
	}
	waitGroup.Wait()
	if kinds := kindsFor(t, early, timeline.ShowID); !slices.Equal(kinds, []notice.Kind{notice.EveningReminder}) {
		t.Errorf("early: %v", kinds)
	}
	// Who asked an hour before knows the hour, and who did not ask hears nothing.
	if len(kindsFor(t, late, timeline.ShowID)) != 0 || len(kindsFor(t, silent, timeline.ShowID)) != 0 {
		t.Error("somebody was disturbed for nothing")
	}
}

func TestATicketAndACancellationAreToldWithTheTransaction(t *testing.T) {
	showID, manager := newTicketedShow(t, 5, 2)
	visitor := newGuest(t, "visitor")
	order, err := buy(t, visitor, showID, 5)
	if err != nil {
		t.Fatal(err)
	}
	if len(kindsFor(t, visitor, showID)) != 0 {
		t.Fatal("nothing is sold yet")
	}
	for range 2 { // the wallet may answer twice
		answer(t, order, application.WalletCharge, true, 1)
	}
	if kinds := kindsFor(t, visitor, showID); !slices.Equal(kinds, []notice.Kind{notice.TicketIssued}) {
		t.Fatalf("%v", kinds)
	}
	if _, err := house().Cancel(t.Context(), manager, showID); err != nil {
		t.Fatal(err)
	}
	sweeper := application.Sweeper{Office: office(), Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	for range 2 {
		if _, err := sweeper.Sweep(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	if kinds := kindsFor(t, visitor, showID); !slices.Equal(kinds, []notice.Kind{notice.EveningCancelled, notice.TicketIssued}) {
		t.Errorf("%v", kinds)
	}
}

func TestAFreePlaceIsOfferedToTheFirstInTheQueue(t *testing.T) {
	showID, _ := newTicketedShow(t, 5, 1)
	now := system.Clock{}.Now()
	queue := make([]guest.Guest, 5)
	for index := range queue {
		queue[index] = newGuest(t, "waiting")
		ask(t, queue[index], showID, notice.WishPlace, now.Add(time.Duration(index)*time.Second))
	}
	told := func() (count int) {
		for index, visitor := range queue {
			if len(kindsFor(t, visitor, showID)) > 0 {
				if index != count {
					t.Fatalf("number %d was told before the others", index)
				}
				count++
			}
		}
		return count
	}
	for _, round := range []struct {
		after    time.Duration
		expected int
	}{{time.Minute, 3}, {2 * time.Minute, 3}, {notice.PlaceAnswerTime + 2*time.Minute, 5}} {
		if err := herald(now.Add(round.after)).Announce(t.Context()); err != nil {
			t.Fatal(err)
		}
		if count := told(); count != round.expected {
			t.Fatalf("after %v %d were told", round.after, count)
		}
	}
	wishes, err := notices(system.Clock{}).Wishes(t.Context(), queue[0])
	if err != nil || len(wishes) != 0 {
		t.Errorf("who was told waits for nothing: %v, %v", wishes, err)
	}
}

func TestASwitchSilencesOneKind(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	visitor, manager := newGuest(t, "visitor"), newManager(t)
	ask(t, visitor, timeline.ShowID, notice.WishReminder, timeline.StartsAt.Add(-24*time.Hour))
	turn := func(isOn bool) {
		t.Helper()
		for _, channel := range notice.EveryChannel {
			if err := house().SwitchNotice(t.Context(), manager, notice.Switch{Kind: notice.EveningReminder, Channel: channel}, isOn); err != nil {
				t.Fatal(err)
			}
		}
	}
	turn(false)
	defer turn(true)
	at := herald(timeline.StartsAt.Add(-time.Minute))
	if err := at.Announce(t.Context()); err != nil || len(kindsFor(t, visitor, timeline.ShowID)) != 0 {
		t.Fatalf("told although it is off, %v", err)
	}
	turn(true)
	if err := at.Announce(t.Context()); err != nil || len(kindsFor(t, visitor, timeline.ShowID)) != 1 {
		t.Fatalf("not told although it is on again, %v", err)
	}
	if err := house().SwitchNotice(t.Context(), manager, notice.Switch{Kind: "advertisement", Channel: notice.ByMail}, true); !errors.Is(err, application.ErrUnknownSwitch) {
		t.Errorf("%v", err)
	}
}

// codes remembers what would have been sent.
type codes struct {
	application.Mailer
	last string
}

func (codes *codes) SendCode(_ context.Context, _, code string) error { codes.last = code; return nil }

func TestOnlyAConfirmedMailboxGetsLetters(t *testing.T) {
	timeline, _ := newShow(t, show.ModeOnce)
	confirmed, stranger := newGuest(t, "confirmed"), newGuest(t, "stranger")
	sent := &codes{}
	mailboxes := application.Mailboxes{Work: work(), Mailer: sent, Identifiers: identifiers, Limiter: allowAll{}, Clock: system.Clock{}}
	for _, visitor := range []guest.Guest{confirmed, stranger} {
		if err := mailboxes.Put(t.Context(), visitor, "an@example.org", "Europe/Paris", "network"); err != nil {
			t.Fatal(err)
		}
		if err := mailboxes.Confirm(t.Context(), visitor, "wrong"); !errors.Is(err, notice.ErrWrongCode) {
			t.Fatal(err)
		}
		if visitor.ID == confirmed.ID {
			if err := mailboxes.Confirm(t.Context(), visitor, sent.last); err != nil {
				t.Fatal(err)
			}
		}
		ask(t, visitor, timeline.ShowID, notice.WishReminder, timeline.StartsAt.Add(-24*time.Hour))
	}
	for range notice.CodeAttempts {
		_ = mailboxes.Confirm(t.Context(), stranger, "wrong")
	}
	if err := mailboxes.Confirm(t.Context(), stranger, sent.last); !errors.Is(err, notice.ErrCodeOver) {
		t.Fatalf("the right code after too many wrong ones: %v", err)
	}
	now := timeline.StartsAt.Add(-time.Minute)
	if err := herald(now).Announce(t.Context()); err != nil {
		t.Fatal(err)
	}
	take := func(now time.Time) (found []application.Letter) {
		t.Helper()
		letters, err := Letters{pool}.Take(t.Context(), now, now.Add(time.Minute), 100)
		if err != nil {
			t.Fatal(err)
		}
		return slices.DeleteFunc(letters, func(letter application.Letter) bool { return letter.ShowID != timeline.ShowID })
	}
	letters := take(now)
	if len(letters) != 1 || letters[0].Address != "an@example.org" || letters[0].TimeZone != "Europe/Paris" || letters[0].Attempts != 1 {
		t.Fatalf("%+v", letters)
	}
	if again := take(now); len(again) != 0 {
		t.Error("a letter that is on its way was taken twice")
	}
	// The link in the letter works without any session, and what waits is dropped.
	if err := mailboxes.Cancel(t.Context(), letters[0].OffCode, "network"); err != nil {
		t.Fatal(err)
	}
	if _, err := mailboxes.Find(t.Context(), confirmed); !errors.Is(err, notice.ErrNoMailbox) {
		t.Errorf("the address is still there: %v", err)
	}
	if left := take(now.Add(2 * time.Minute)); len(left) != 0 {
		t.Error("a letter was sent after the guest ended them")
	}
}
