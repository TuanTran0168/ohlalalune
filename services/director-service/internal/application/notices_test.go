package application

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"
)

// bag is what a postman carries, and what became of it.
type bag struct {
	letters   []Letter
	postponed map[string]time.Time
	sent      []string
	givenUp   []string
	problems  map[string]error
}

func (bag *bag) Take(context.Context, time.Time, time.Time, int) ([]Letter, error) {
	return bag.letters, nil
}
func (bag *bag) Postpone(_ context.Context, noticeID string, until time.Time) error {
	bag.postponed[noticeID] = until
	return nil
}
func (bag *bag) MarkSent(_ context.Context, noticeID string) error {
	bag.sent = append(bag.sent, noticeID)
	return nil
}
func (bag *bag) GiveUp(_ context.Context, noticeID string) error {
	bag.givenUp = append(bag.givenUp, noticeID)
	return nil
}
func (bag *bag) SendCode(context.Context, string, string) error { return nil }
func (bag *bag) Send(_ context.Context, letter Letter) error    { return bag.problems[letter.NoticeID] }

func TestAMailboxThatIsGoneDoesNotStopTheOtherLetters(t *testing.T) {
	store := newMemory()
	store.now = startsAt
	carried := &bag{
		letters:   []Letter{{NoticeID: "a"}, {NoticeID: "gone"}, {NoticeID: "b"}},
		postponed: map[string]time.Time{}, problems: map[string]error{"gone": ErrMailRefused},
	}
	if _, err := (Postman{Letters: carried, Mailer: carried, Clock: store, Logger: quiet}).Deliver(t.Context()); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(carried.sent, []string{"a", "b"}) || !slices.Equal(carried.givenUp, []string{"gone"}) {
		t.Errorf("sent %v, given up %v", carried.sent, carried.givenUp)
	}
}

func TestLettersWaitWhileTheMailServerIsDown(t *testing.T) {
	store := newMemory()
	store.now = startsAt
	down := errors.New("connection refused")
	carried := &bag{
		letters:   []Letter{{NoticeID: "a", Attempts: 1}, {NoticeID: "b", Attempts: 1}, {NoticeID: "c", Attempts: 3}},
		postponed: map[string]time.Time{}, problems: map[string]error{"b": down},
	}
	isMore, err := Postman{Letters: carried, Mailer: carried, Clock: store, Logger: quiet}.Deliver(t.Context())
	if !errors.Is(err, down) || isMore {
		t.Fatalf("more %v, %v", isMore, err)
	}
	if !slices.Equal(carried.sent, []string{"a"}) || len(carried.givenUp) != 0 {
		t.Errorf("sent %v, given up %v", carried.sent, carried.givenUp)
	}
	if !carried.postponed["b"].Equal(startsAt.Add(time.Minute)) || !carried.postponed["c"].Equal(startsAt.Add(4*time.Minute)) {
		t.Errorf("postponed %v", carried.postponed)
	}
}
