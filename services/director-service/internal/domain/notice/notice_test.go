package notice

import (
	"testing"
	"time"
)

func TestWhatIsSwitchedOnAtFirst(t *testing.T) {
	for _, kind := range EveryKind {
		routes := Switches{}.RoutesOf(kind)
		isMailed := kind != TicketIssued && kind != FavouriteSong
		if !routes.OnSite || routes.ByMail != isMailed || routes.ByPush != (kind != TicketIssued) {
			t.Errorf("%s: %+v", kind, routes)
		}
	}
	changed := Switches{{TicketIssued, ByMail}: true, {PlaceFree, OnSite}: false, {PlaceFree, ByMail}: false, {PlaceFree, ByPush}: false}
	if !changed.RoutesOf(TicketIssued).ByMail || !changed.RoutesOf(PlaceFree).IsSilent() || changed.RoutesOf(EveningReminder).IsSilent() {
		t.Error("a switch changes one kind on one channel")
	}
	if (Switch{"advertisement", ByMail}).IsKnown() || (Switch{PlaceFree, "pigeon"}).IsKnown() || !(Switch{PlaceFree, ByMail}).IsKnown() {
		t.Error("only what exists can be switched")
	}
}

func TestRetriesGrowUpToALimit(t *testing.T) {
	for attempts, expected := range map[int]time.Duration{1: time.Minute, 2: 2 * time.Minute, 4: 8 * time.Minute, 7: time.Hour, 60: time.Hour} {
		if wait := RetryAfter(attempts); wait != expected {
			t.Errorf("after %d attempts: %v", attempts, wait)
		}
	}
}

func TestAReminderIsWorthlessOnceTheShowBegins(t *testing.T) {
	now := time.Date(2027, 1, 16, 12, 0, 0, 0, time.UTC)
	startsAt := now.Add(time.Hour)
	if !UsefulUntil(EveningReminder, startsAt, now).Equal(startsAt) || !UsefulUntil(EveningCancelled, startsAt, now).After(startsAt) {
		t.Error("news of a cancellation is useful after the hour, a reminder is not")
	}
	if TellAbout(-1) != 0 || TellAbout(2) != 6 {
		t.Error("nobody is told about places that do not exist")
	}
}

func TestAddresses(t *testing.T) {
	for address, isRight := range map[string]bool{
		"an@example.org": true, "an.nguyen+tea@mail.example.co": true,
		"": false, "an": false, "an@localhost": false, "An <an@example.org>": false, "an@example.org, binh@example.org": false,
		"an@example.org\r\nBcc: binh@example.org": false, "an@example.org\n": false, "\"an b\"@example.org": false,
	} {
		if err := (Mailbox{Address: address, TimeZone: "Asia/Ho_Chi_Minh"}).Check(); (err == nil) != isRight {
			t.Errorf("%q: %v", address, err)
		}
	}
	for zone, isRight := range map[string]bool{"UTC": true, "America/Argentina/Buenos_Aires": true, "Etc/GMT+7": true, "": false, "../../etc/passwd": false} {
		if err := (Mailbox{Address: "an@example.org", TimeZone: zone}).Check(); (err == nil) != isRight {
			t.Errorf("%q: %v", zone, err)
		}
	}
}

func TestACodeEnds(t *testing.T) {
	now := time.Date(2027, 1, 16, 12, 0, 0, 0, time.UTC)
	challenge := Challenge{ExpiresAt: now.Add(time.Minute), Attempts: CodeAttempts}
	if challenge.IsOver(now) || !challenge.IsOver(now.Add(time.Minute)) {
		t.Error("a code lasts until its last moment")
	}
	challenge.Attempts++
	if !challenge.IsOver(now) {
		t.Error("nobody may go on guessing")
	}
}
