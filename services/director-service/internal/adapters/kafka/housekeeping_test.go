package kafka

import (
	"os"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/housekeeping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	rules "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
	records "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/kafka"
	rows "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/postgres"
)

func TestTheRulesNameTopicsThatMayBeCleaned(t *testing.T) {
	address := os.Getenv("TEST_KAFKA_BROKERS")
	if address == "" {
		t.Skip("TEST_KAFKA_BROKERS is not set")
	}
	client, err := NewClient([]string{address})
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	if err := EnsureTopics(t.Context(), client, 1); err != nil {
		t.Fatal(err)
	}
	plan, err := rules.Read("../../../housekeeping.yaml", rules.Join(rows.Kinds(nil), records.Kinds(client), housekeeping.Kinds(application.Maintenance{}, application.GuestSongs{})))
	if err != nil {
		t.Fatal(err)
	}
	for _, chore := range plan.Chores {
		if chore.Name != "What was told in Kafka" {
			continue
		}
		if _, err := chore.Do(t.Context(), time.Now()); err != nil {
			t.Error(err)
		}
		return
	}
	t.Error("the rule is not in the file")
}
