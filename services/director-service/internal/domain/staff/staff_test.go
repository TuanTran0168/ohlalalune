package staff

import (
	"errors"
	"testing"
)

func TestUshersOnlyLook(t *testing.T) {
	for _, permission := range permissions[RoleManager] {
		if !(Member{Role: RoleManager}).May(permission) {
			t.Errorf("a manager may not %s", permission)
		}
		if may := (Member{Role: RoleUsher}).May(permission); may != (permission == ViewHouse) {
			t.Errorf("an usher may %s: %v", permission, may)
		}
	}
	if (Member{Role: "stranger"}).May(ViewHouse) || (Member{}).May(ViewHouse) {
		t.Error("an unknown role may do nothing")
	}
}

func TestCheck(t *testing.T) {
	if err := (Member{Username: "bar.counter-2", Role: RoleUsher}).Check(); err != nil {
		t.Error(err)
	}
	for _, username := range []string{"", "ab", "Lan", "-lan", "lan lan", "lan@example"} {
		if err := (Member{Username: username, Role: RoleUsher}).Check(); !errors.Is(err, ErrInvalidUsername) {
			t.Errorf("%q: %v", username, err)
		}
	}
	if err := (Member{Username: "lan", Role: "owner"}).Check(); !errors.Is(err, ErrUnknownRole) {
		t.Error(err)
	}
}
