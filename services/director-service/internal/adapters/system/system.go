// Package system gives the application the real clock and real randomness.
package system

import (
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"math/big"
	"time"

	"github.com/google/uuid"
)

type Clock struct{}

// Now has millisecond precision, like every contract: a value must be the same
// before and after it travels.
func (Clock) Now() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }

type Identifiers struct{}

// NewID sorts by time, which keeps the indexes of large tables compact.
func (Identifiers) NewID() string { return uuid.Must(uuid.NewV7()).String() }

const secretBytes = 32

func (Identifiers) NewSecret() string {
	bytes := make([]byte, secretBytes)
	_, _ = rand.Read(bytes) // never fails: crypto/rand ends the process instead
	return base64.RawURLEncoding.EncodeToString(bytes)
}

// NewInviteCode has at least 128 random bits, so it cannot be guessed.
func (Identifiers) NewInviteCode() string { return rand.Text() }

// voucherLength gives 50 random bits. A guest may try ten codes a minute.
const voucherLength = 10

func (Identifiers) NewVoucherCode() string { return rand.Text()[:voucherLength] }

const mailCodes = 1_000_000

func (Identifiers) NewMailCode() string {
	number, _ := rand.Int(rand.Reader, big.NewInt(mailCodes)) // never fails, like above
	return fmt.Sprintf("%06d", number)
}
