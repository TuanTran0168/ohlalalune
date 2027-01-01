package files

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
)

func read(t *testing.T, rule string) (housekeeping.Plan, error) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "housekeeping.yaml")
	if err := os.WriteFile(path, []byte("rules:\n  - "+rule), 0o600); err != nil {
		t.Fatal(err)
	}
	return housekeeping.Read(path, Kinds())
}

func TestOnlyOldFilesWithThatNameGo(t *testing.T) {
	folder := t.TempDir()
	now := time.Now()
	old := now.Add(-8 * 24 * time.Hour)
	for name, changedAt := range map[string]time.Time{"old.log": old, "new.log": now, "old.txt": old} {
		if err := os.WriteFile(filepath.Join(folder, name), nil, 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(filepath.Join(folder, name), changedAt, changedAt); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(folder, "folder.log"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(filepath.Join(folder, "folder.log"), old, old); err != nil {
		t.Fatal(err)
	}
	plan, err := read(t, fmt.Sprintf("{ name: Logs, uses: files.delete, older_than: 7d, with: { folder: '%s', names: '*.log' } }", folder))
	if err != nil {
		t.Fatal(err)
	}
	if removed, err := plan.Chores[0].Do(t.Context(), now); err != nil || removed != 1 {
		t.Errorf("removed %d, %v", removed, err)
	}
	for name, isLeft := range map[string]bool{"old.log": false, "new.log": true, "old.txt": true, "folder.log": true} {
		if _, err := os.Stat(filepath.Join(folder, name)); (err == nil) != isLeft {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestAVagueRuleIsRefused(t *testing.T) {
	for _, rule := range []string{
		"{ name: No age, uses: files.delete, with: { folder: /logs, names: '*.log' } }",
		"{ name: Somewhere, uses: files.delete, older_than: 7d, with: { folder: logs, names: '*.log' } }",
		"{ name: Everything, uses: files.delete, older_than: 7d, with: { folder: /logs } }",
	} {
		if _, err := read(t, rule); err == nil {
			t.Errorf("%s was accepted", rule)
		}
	}
}
