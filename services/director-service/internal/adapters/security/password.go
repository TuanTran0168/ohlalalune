package security

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strings"

	"golang.org/x/crypto/argon2"
)

// The parameters OWASP recommends for Argon2id. They are part of every stored
// hash, so they can be raised without locking anybody out.
const (
	argonMemoryKibibytes = 19 * 1024
	argonPasses          = 2
	argonThreads         = 1
	argonKeyBytes        = 32
	argonSaltBytes       = 16
	argonFormat          = "$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s"
	argonParts           = 6
)

type Passwords struct{ decoy string }

func NewPasswords() Passwords {
	return Passwords{decoy: Passwords{}.Hash(rand.Text())}
}

func (Passwords) Hash(password string) string {
	salt := make([]byte, argonSaltBytes)
	_, _ = rand.Read(salt) // never fails: crypto/rand ends the process instead
	key := argon2.IDKey([]byte(password), salt, argonPasses, argonMemoryKibibytes, argonThreads, argonKeyBytes)
	encode := base64.RawStdEncoding.EncodeToString
	return fmt.Sprintf(argonFormat, argon2.Version, argonMemoryKibibytes, argonPasses, argonThreads, encode(salt), encode(key))
}

func (passwords Passwords) Matches(password, hash string) bool {
	isDecoy := hash == ""
	if isDecoy {
		hash = passwords.decoy
	}
	return matches(password, hash) && !isDecoy
}

func matches(password, hash string) bool {
	parts := strings.Split(hash, "$")
	var (
		memory, passes uint32
		threads        uint8
	)
	if len(parts) != argonParts || parts[1] != "argon2id" || parts[2] != fmt.Sprintf("v=%d", argon2.Version) {
		return false
	}
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &memory, &passes, &threads); err != nil {
		return false
	}
	salt, saltErr := base64.RawStdEncoding.DecodeString(parts[4])
	key, keyErr := base64.RawStdEncoding.DecodeString(parts[5])
	if saltErr != nil || keyErr != nil || len(key) == 0 {
		return false
	}
	computed := argon2.IDKey([]byte(password), salt, passes, memory, threads, uint32(len(key)))
	return subtle.ConstantTimeCompare(computed, key) == 1
}
