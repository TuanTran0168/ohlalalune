package guest

import (
	"strings"
	"testing"
)

func TestCleanDisplayName(t *testing.T) {
	for raw, expected := range map[string]string{
		"  Trăng \t rằm ":       "Trăng rằm",
		"Mây\u202Eevil":         "Mâyevil",
		"zero\u200Bwidth":       "zerowidth",
		"nul\u0000byte":         "nulbyte",
		strings.Repeat("ơ", 24): strings.Repeat("ơ", 24),
	} {
		if name, err := CleanDisplayName(raw); err != nil || name != expected {
			t.Errorf("%q became %q, %v", raw, name, err)
		}
	}
	for _, raw := range []string{"", "   ", "\u200B", strings.Repeat("a", 25), "\xff"} {
		if name, err := CleanDisplayName(raw); err == nil {
			t.Errorf("%q was accepted as %q", raw, name)
		}
	}
}
