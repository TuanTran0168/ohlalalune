package application

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

// Without the shared counter this could be used to bury a stranger in letters,
// so these refuse instead of letting everybody through.
var (
	limitCodesPerGuest   = RateLimit{Action: "mail-code", Count: 3, Per: 10 * time.Minute, RefusesWhenUnsure: true}
	limitCodesPerNetwork = RateLimit{Action: "mail-code-network", Count: 20, Per: time.Hour, RefusesWhenUnsure: true}
	limitCodesPerMailbox = RateLimit{Action: "mail-code-address", Count: 3, Per: time.Hour, RefusesWhenUnsure: true}
	limitCancellations   = RateLimit{Action: "mail-cancellation", Count: 20, Per: time.Minute}
)

// Mailboxes keeps the addresses of guests who want letters.
type Mailboxes struct {
	Work        UnitOfWork
	Mailer      Mailer // nil where no mail server is connected
	Identifiers IdentifierGenerator
	Limiter     RateLimiter
	Clock       Clock
}

func (mailboxes Mailboxes) IsOffered() bool { return mailboxes.Mailer != nil }

func (mailboxes Mailboxes) Find(ctx context.Context, visitor guest.Guest) (notice.Mailbox, error) {
	return mailboxes.Work.Direct().Mailboxes.Find(ctx, visitor.ID)
}

// Put sends a code to the address. Nothing else goes there until it comes back.
func (mailboxes Mailboxes) Put(ctx context.Context, visitor guest.Guest, address, timeZone, networkAddress string) error {
	if !mailboxes.IsOffered() {
		return ErrMailUnavailable
	}
	mailbox := notice.Mailbox{GuestID: visitor.ID, Address: address, TimeZone: timeZone, OffCode: mailboxes.Identifiers.NewSecret()}
	if err := mailbox.Check(); err != nil {
		return err
	}
	addressMark := fmt.Sprintf("%x", hashSecret(mailbox.SameAs()))
	if !mailboxes.Limiter.Allow(ctx, limitCodesPerGuest, visitor.ID) || !mailboxes.Limiter.Allow(ctx, limitCodesPerNetwork, networkAddress) ||
		!mailboxes.Limiter.Allow(ctx, limitCodesPerMailbox, addressMark) {
		return ErrRateLimited
	}
	code := mailboxes.Identifiers.NewMailCode()
	challenge := notice.Challenge{CodeHash: hashCode(visitor.ID, code), ExpiresAt: mailboxes.Clock.Now().Add(notice.CodeLifetime)}
	if err := mailboxes.Work.Direct().Mailboxes.Put(ctx, mailbox, challenge); err != nil {
		return err
	}
	if err := mailboxes.Mailer.SendCode(ctx, address, code); err != nil {
		return errors.Join(ErrMailUnavailable, err)
	}
	return nil
}

func (mailboxes Mailboxes) Confirm(ctx context.Context, visitor guest.Guest, code string) error {
	store := mailboxes.Work.Direct().Mailboxes
	challenge, err := store.CountAttempt(ctx, visitor.ID)
	if err != nil {
		return err
	}
	if challenge.IsOver(mailboxes.Clock.Now()) {
		return notice.ErrCodeOver
	}
	if subtle.ConstantTimeCompare(challenge.CodeHash, hashCode(visitor.ID, code)) != 1 {
		return notice.ErrWrongCode
	}
	return store.Confirm(ctx, visitor.ID)
}

func (mailboxes Mailboxes) Remove(ctx context.Context, visitor guest.Guest) error {
	return mailboxes.Work.Direct().Mailboxes.Remove(ctx, visitor.ID)
}

// Cancel is for whoever holds a letter, with or without a session. It says
// nothing about whether the code was right.
func (mailboxes Mailboxes) Cancel(ctx context.Context, offCode, networkAddress string) error {
	if !mailboxes.Limiter.Allow(ctx, limitCancellations, networkAddress) {
		return ErrRateLimited
	}
	return mailboxes.Work.Direct().Mailboxes.RemoveByOffCode(ctx, offCode)
}

func hashCode(guestID, code string) []byte { return hashSecret(guestID + ":" + code) }

const (
	postEvery = 5 * time.Second
	postBatch = 20
	// letterLimit is for one letter, promisedFor for a whole batch of them.
	letterLimit = 10 * time.Second
	promisedFor = postBatch*letterLimit + time.Minute
)

// Postman carries letters to the mail server. When that is down they wait.
type Postman struct {
	Letters LetterStore
	Mailer  Mailer
	Clock   Clock
	Logger  *slog.Logger
}

func (postman Postman) Run(ctx context.Context) error {
	return carryOn(ctx, func() (isMore bool) {
		isMore, err := postman.Deliver(ctx)
		if err != nil && ctx.Err() == nil {
			postman.Logger.Warn("some letters wait for the next round", "error", err)
		}
		return isMore
	})
}

// carryOn delivers batch after batch, and rests when nothing is waiting.
func carryOn(ctx context.Context, deliver func() (isMore bool)) error {
	ticker := time.NewTicker(postEvery)
	defer ticker.Stop()
	for {
		for ctx.Err() == nil && deliver() {
		}
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
	}
}

// Deliver carries one batch and reports whether there may be another one. It
// stops at the first letter that does not go through: the others would not either.
func (postman Postman) Deliver(ctx context.Context) (isMore bool, err error) {
	now := postman.Clock.Now()
	letters, err := postman.Letters.Take(ctx, now, now.Add(promisedFor), postBatch)
	if err != nil {
		return false, err
	}
	for index, letter := range letters {
		err := postman.send(ctx, letter)
		switch {
		case err == nil:
			err = postman.Letters.MarkSent(ctx, letter.NoticeID)
		case errors.Is(err, ErrMailRefused):
			postman.Logger.Warn("a letter was refused", "noticeId", letter.NoticeID, "error", err)
			err = postman.Letters.GiveUp(ctx, letter.NoticeID)
		default:
			return false, errors.Join(err, postman.postpone(ctx, letters[index:]))
		}
		if err != nil {
			return false, err
		}
	}
	return len(letters) == postBatch, nil
}

func (postman Postman) send(ctx context.Context, letter Letter) error {
	ctx, cancel := context.WithTimeout(ctx, letterLimit)
	defer cancel()
	return postman.Mailer.Send(ctx, letter)
}

func (postman Postman) postpone(ctx context.Context, letters []Letter) error {
	var problems []error
	for _, letter := range letters {
		problems = append(problems, postman.Letters.Postpone(ctx, letter.NoticeID, postman.Clock.Now().Add(notice.RetryAfter(letter.Attempts))))
	}
	return errors.Join(problems...)
}
