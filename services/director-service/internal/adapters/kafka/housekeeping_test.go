package kafka

import (
	"errors"
	"os"
	"testing"
	"time"

	"github.com/twmb/franz-go/pkg/kerr"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/housekeeping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	rules "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
	records "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/kafka"
	rows "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/postgres"
)

const (
	attempts        = 50
	betweenAttempts = 200 * time.Millisecond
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
		// A broker does not know at once where a new topic is.
		for range attempts {
			if _, err = chore.Do(t.Context(), time.Now()); !errors.Is(err, kerr.UnknownTopicOrPartition) {
				break
			}
			time.Sleep(betweenAttempts)
		}
		if err != nil {
			t.Error(err)
		}
		return
	}
	t.Error("the rule is not in the file")
}
