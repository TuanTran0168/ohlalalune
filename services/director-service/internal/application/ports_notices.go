package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

var (
	ErrMailUnavailable = errors.New("letters cannot be sent at the moment")
	ErrUnknownSwitch   = errors.New("this switch does not exist")
	// ErrMailRefused is final: trying again would not help.
	ErrMailRefused = errors.New("the mail server refuses this letter")
)

// News is one thing to tell. Reference tells apart two notices of the same kind
// about the same show, and is empty when there can only be one.
type News struct {
	Kind        notice.Kind
	ShowID      string
	Reference   string
	Routes      notice.Routes
	UsefulUntil time.Time
}

type ListedNotice struct {
	ID        string
	Kind      notice.Kind
	ShowID    string
	ShowTitle string
	StartsAt  time.Time
	CreatedAt time.Time
	IsSeen    bool
}

// Reader is somebody who has to be told about a show.
type Reader struct {
	GuestID  string
	ShowID   string
	StartsAt time.Time
}

type ShowWish struct {
	ShowID string
	Wish   notice.Wish
}

// FreePlaces is a show that was sold out and is not any more.
type FreePlaces struct {
	ShowID   string
	StartsAt time.Time
	Places   int
}

type NoticeStore interface {
	// Tell writes the news down for every guest who does not have it yet.
	Tell(ctx context.Context, news News, guestIDs []string, now time.Time) error
	// ListFor returns the newest notices first.
	ListFor(ctx context.Context, guestID string) ([]ListedNotice, error)
	MarkSeen(ctx context.Context, guestID string, now time.Time) error
	Forget(ctx context.Context, createdBefore time.Time) error

	// ListUnreminded returns ticket holders and everybody who asked, for shows
	// that begin in between. Who came later than remindBefore ahead knows already.
	ListUnreminded(ctx context.Context, startsAfter, startsBefore time.Time, remindBefore time.Duration, limit int) ([]Reader, error)
	// ListUntoldOfCancellation is about those who asked for a reminder. Tickets
	// are told about when they are paid back.
	ListUntoldOfCancellation(ctx context.Context, limit int) ([]Reader, error)

	// PutWish returns ErrShowNotFound for a show nobody can wait for.
	PutWish(ctx context.Context, guestID string, wish ShowWish, now time.Time) error
	RemoveWish(ctx context.Context, guestID, showID string) error
	// ListWishes returns what the guest still waits for.
	ListWishes(ctx context.Context, guestID string, now time.Time) ([]ShowWish, error)
	// ListFreePlaces leaves out shows somebody was told about after the given moment.
	ListFreePlaces(ctx context.Context, now, toldBefore time.Time) ([]FreePlaces, error)
	// TakeWaiting marks the first in the queue as told and returns them.
	TakeWaiting(ctx context.Context, showID string, count int, now time.Time) (guestIDs []string, err error)
	// LockRound reports false when another instance is doing this round. It holds
	// until the transaction ends.
	LockRound(ctx context.Context) (isOurs bool, err error)

	ReadSwitches(ctx context.Context) (notice.Switches, error)
	PutSwitch(ctx context.Context, changed notice.Switch, isOn bool, now time.Time) error
}

type MailboxStore interface {
	// Put replaces the address of a guest. It has to be confirmed again.
	Put(ctx context.Context, mailbox notice.Mailbox, challenge notice.Challenge) error
	// Find returns notice.ErrNoMailbox when there is none.
	Find(ctx context.Context, guestID string) (notice.Mailbox, error)
	// CountAttempt returns the challenge with this attempt counted, whatever comes of it.
	CountAttempt(ctx context.Context, guestID string) (notice.Challenge, error)
	Confirm(ctx context.Context, guestID string) error
	Remove(ctx context.Context, guestID string) error
	RemoveByOffCode(ctx context.Context, offCode string) error
}

// Letter is one notice on its way to a mailbox.
type Letter struct {
	NoticeID  string
	Kind      notice.Kind
	ShowID    string
	ShowTitle string
	StartsAt  time.Time
	Address   string
	TimeZone  string
	OffCode   string
	Attempts  int // including the one that is being made
}

type LetterStore interface {
	// Take returns letters that are due and promises them to the caller until
	// the next attempt. What is not useful any more is given up.
	Take(ctx context.Context, now, nextAttempt time.Time, limit int) ([]Letter, error)
	Postpone(ctx context.Context, noticeID string, until time.Time) error
	MarkSent(ctx context.Context, noticeID string) error
	GiveUp(ctx context.Context, noticeID string) error
}

// Mailer hands a letter to a mail server. It returns ErrMailRefused when that
// server will never take it.
type Mailer interface {
	SendCode(ctx context.Context, address, code string) error
	Send(ctx context.Context, letter Letter) error
}
