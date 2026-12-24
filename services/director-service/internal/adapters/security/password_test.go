package security

import (
	"strings"
	"testing"
)

func TestPasswords(t *testing.T) {
	passwords := NewPasswords()
	hash := passwords.Hash("moonlight")
	if !strings.HasPrefix(hash, "$argon2id$v=19$m=19456,t=2,p=1$") || hash == passwords.Hash("moonlight") {
		t.Errorf("hash %q", hash)
	}
	if !passwords.Matches("moonlight", hash) {
		t.Error("the right password was refused")
	}
	for name, wrong := range map[string][2]string{
		"another password":  {"Moonlight", hash},
		"no such account":   {"moonlight", ""},
		"not a hash":        {"moonlight", "moonlight"},
		"broken parameters": {"moonlight", strings.Replace(hash, "m=19456", "m=x", 1)},
		"no key":            {"moonlight", hash[:strings.LastIndex(hash, "$")+1]},
	} {
		if passwords.Matches(wrong[0], wrong[1]) {
			t.Errorf("%s was accepted", name)
		}
	}
}
