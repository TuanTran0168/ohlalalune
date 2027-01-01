package kafka

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/twmb/franz-go/pkg/kadm"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
)

func read(t *testing.T, client *kgo.Client, rule string) (housekeeping.Plan, error) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "housekeeping.yaml")
	if err := os.WriteFile(path, []byte("rules:\n  - "+rule), 0o600); err != nil {
		t.Fatal(err)
	}
	return housekeeping.Read(path, Kinds(client))
}

func TestARuleWithoutAgeOrTopicIsRefused(t *testing.T) {
	for _, rule := range []string{
		"{ name: No age, uses: kafka.delete_records, with: { topics: [letters] } }",
		"{ name: No topic, uses: kafka.delete_records, older_than: 7d }",
	} {
		if _, err := read(t, nil, rule); err == nil {
			t.Errorf("%s was accepted", rule)
		}
	}
}

// This test needs a broker: TEST_KAFKA_BROKERS.
func TestOldRecordsGoUnlessSomebodyStillHasToReadThem(t *testing.T) {
	address := os.Getenv("TEST_KAFKA_BROKERS")
	if address == "" {
		t.Skip("TEST_KAFKA_BROKERS is not set")
	}
	client, err := kgo.NewClient(kgo.SeedBrokers(address))
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	administrator := kadm.NewClient(client)
	name := fmt.Sprintf("housekeeping-test-%d", time.Now().UnixNano())
	letters, state, group := name+"-letters", name+"-state", name+"-readers"
	compact := "compact"
	// The records of this test are older than the topic would keep them.
	forever := "-1"
	for topic, settings := range map[string]map[string]*string{letters: {"retention.ms": &forever}, state: {"cleanup.policy": &compact}} {
		if _, err := administrator.CreateTopic(t.Context(), 1, 1, settings, topic); err != nil {
			t.Fatal(err)
		}
	}
	defer func() { _, _ = administrator.DeleteTopics(t.Context(), letters, state) }()
	now := time.Now()
	for index := range 10 {
		at := now.Add(-10 * 24 * time.Hour)
		if index >= 7 {
			at = now
		}
		if err := client.ProduceSync(t.Context(), &kgo.Record{Topic: letters, Value: []byte("letter"), Timestamp: at}).FirstErr(); err != nil {
			t.Fatal(err)
		}
	}
	do := func(topic string) (int64, error) {
		t.Helper()
		plan, err := read(t, client, "{ name: Letters, uses: kafka.delete_records, older_than: 7d, with: { topics: ["+topic+"] } }")
		if err != nil {
			t.Fatal(err)
		}
		return plan.Chores[0].Do(t.Context(), now)
	}
	readUpTo := func(offset int64) {
		t.Helper()
		offsets := kadm.Offsets{}
		offsets.AddOffset(letters, 0, offset, -1)
		if answer, err := administrator.CommitOffsets(t.Context(), group, offsets); err != nil || answer.Error() != nil {
			t.Fatal(err, answer.Error())
		}
	}

	readUpTo(4)
	if removed, err := do(letters); err != nil || removed != 4 {
		t.Errorf("behind: %d removed, %v", removed, err)
	}
	readUpTo(10)
	if removed, err := do(letters); err != nil || removed != 3 {
		t.Errorf("read: %d removed, %v", removed, err)
	}
	if removed, err := do(letters); err != nil || removed != 0 {
		t.Errorf("again: %d removed, %v", removed, err)
	}
	if _, err := do(state); err == nil || !strings.Contains(err.Error(), "newest record") {
		t.Errorf("a compacted topic: %v", err)
	}
	if _, err := do(name + "-nowhere"); err == nil {
		t.Error("a topic that does not exist was cleaned")
	}
}
