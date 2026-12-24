package storage

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTheWorkshopIsSweptAfterACrash(t *testing.T) {
	workshop := Workshop{Directory: t.TempDir()}
	left, _, err := workshop.Open() // nobody came back to clean it
	if err != nil {
		t.Fatal(err)
	}
	other := filepath.Join(workshop.Directory, "somebody-elses")
	if err := os.WriteFile(other, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := workshop.Clear(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(left); !os.IsNotExist(err) {
		t.Errorf("it is still there: %v", err)
	}
	if _, err := os.Stat(other); err != nil {
		t.Errorf("another file: %v", err)
	}
}
