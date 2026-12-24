package programmefile

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
)

func TestEveryProgrammeInTheRepositoryIsValid(t *testing.T) {
	paths, err := filepath.Glob("../../../../../programmes/*.yaml")
	if err != nil || len(paths) == 0 {
		t.Fatalf("no programmes found: %v", err)
	}
	for _, path := range paths {
		file, err := os.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		defer file.Close()
		plan, err := Read(file, filepath.Dir(path))
		if err != nil {
			t.Errorf("%s: %v", path, err)
			continue
		}
		if _, _, err := programme.Compile(plan, system.Identifiers{}.NewID); err != nil {
			t.Errorf("%s: %v", path, err)
		}
	}
}

func TestMisspelledFieldsAreRefused(t *testing.T) {
	if _, err := Read(strings.NewReader("title: x\nscenerys: [velvet_room]\n"), "."); err == nil || !strings.Contains(err.Error(), "scenerys") {
		t.Errorf("%v", err)
	}
}
