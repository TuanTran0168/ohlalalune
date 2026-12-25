package notice

import (
	"errors"
	"regexp"
	"strings"
	"time"
)

var (
	ErrInvalidAddress  = errors.New("this is not a mail address")
	ErrUnknownTimeZone = errors.New("the time zone is not known")
	ErrNoMailbox       = errors.New("this guest gave no mail address")
	ErrWrongCode       = errors.New("the code is wrong")
	ErrCodeOver        = errors.New("the code is too old, or was tried too often")
	ErrUnknownWish     = errors.New("nobody can be told about this")
)

const (
	CodeLifetime = 15 * time.Minute
	// CodeAttempts leaves a guesser one chance in 200,000.
	CodeAttempts   = 5
	longestAddress = 254
)

var (
	// Whether the address works is found out with a code. This only keeps out what
	// could write its own headers: spaces, line breaks, quotes and a second address.
	addressPattern  = regexp.MustCompile(`^[A-Za-z0-9.!#$%&'*+/=?^_{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$`)
	timeZonePattern = regexp.MustCompile(`^[A-Za-z]+([/_+-][A-Za-z0-9]+)*$`)
)

// Mailbox is where a guest wants to get letters.
type Mailbox struct {
	GuestID     string
	Address     string
	TimeZone    string // of the guest, because letters name an hour
	OffCode     string // stands at the end of every letter and can only end them
	IsConfirmed bool
}

// Check looks at what the guest wrote. The rest of a mailbox is made here.
func (mailbox Mailbox) Check() error {
	if len(mailbox.Address) > longestAddress || !addressPattern.MatchString(mailbox.Address) {
		return ErrInvalidAddress
	}
	if !timeZonePattern.MatchString(mailbox.TimeZone) {
		return ErrUnknownTimeZone
	}
	return nil
}

// SameAs is equal for two ways of writing one address.
func (mailbox Mailbox) SameAs() string { return strings.ToLower(mailbox.Address) }

// Challenge is the code that was sent to an address nobody has confirmed yet.
type Challenge struct {
	CodeHash  []byte
	ExpiresAt time.Time
	Attempts  int // including the one that is being made
}

func (challenge Challenge) IsOver(now time.Time) bool {
	return !challenge.ExpiresAt.After(now) || challenge.Attempts > CodeAttempts
}
