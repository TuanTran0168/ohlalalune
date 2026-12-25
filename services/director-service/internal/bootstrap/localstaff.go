package bootstrap

import (
	"errors"

	"github.com/TuanTran0168/ohlalalune/shared/go/configuration"
)

var errNotLocal = errors.New("LOCAL_STAFF_USERNAME is only for a developer's machine, where IS_SECURE is false")

// LocalStaff is an account whose password is written in the repository.
type LocalStaff struct{ Username, Password string }

// ReadLocalStaff refuses where the site is meant for guests: whoever has read
// the repository would know the password. Without a name there is no account.
func ReadLocalStaff(getEnvironment func(string) string) (LocalStaff, error) {
	reader := configuration.NewReader(getEnvironment)
	account := LocalStaff{Username: reader.Text("LOCAL_STAFF_USERNAME", "")}
	if account.Username == "" {
		return LocalStaff{}, nil
	}
	if reader.Text("IS_SECURE", yes) == yes {
		return LocalStaff{}, errNotLocal
	}
	account.Password = reader.Required("LOCAL_STAFF_PASSWORD")
	return account, reader.Err()
}
