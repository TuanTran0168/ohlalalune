package postgres

import (
	"slices"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/housekeeping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	rules "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/files"
	records "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/kafka"
	rows "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/postgres"
)

const inKafka = "What was told in Kafka"

// tidy follows the rules the Director is shipped with, or only those with the given
// names, as if it were the given moment.
func tidy(t *testing.T, now time.Time, names ...string) {
	t.Helper()
	maintenance := application.Maintenance{Work: work(), Tables: tables()}
	plan, err := rules.Read("../../../housekeeping.yaml", rules.Join(rows.Kinds(pool), records.Kinds(nil), files.Kinds(), housekeeping.Kinds(maintenance, guestSongs(now))))
	if err != nil {
		t.Fatal(err)
	}
	followed := 0
	for _, chore := range plan.Chores {
		if chore.Name == inKafka || (len(names) > 0 && !slices.Contains(names, chore.Name)) {
			continue
		}
		followed++
		if _, err := chore.Do(t.Context(), now); err != nil {
			t.Errorf("%s: %v", chore.Name, err)
		}
	}
	if followed < max(1, len(names)) {
		t.Fatalf("only %d of %v are in the file", followed, names)
	}
}
