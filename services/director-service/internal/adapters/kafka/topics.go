// Package kafka connects the Director to Kafka.
package kafka

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/twmb/franz-go/pkg/kadm"
	"github.com/twmb/franz-go/pkg/kerr"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
)

// partitions starts wide on purpose: raising it later would move keys to other
// partitions and break their order.
const partitions = 12

const day = 24 * time.Hour

type topicSettings map[string]string

func compacted() topicSettings { return topicSettings{"cleanup.policy": "compact"} }

func keptFor(duration time.Duration) topicSettings {
	return topicSettings{"cleanup.policy": "delete", "retention.ms": strconv.FormatInt(duration.Milliseconds(), 10)}
}

var topics = map[string]topicSettings{
	contracts.TopicShowTimeline:         compacted(),
	contracts.TopicTableState:           compacted(),
	contracts.TopicModerationState:      compacted(),
	contracts.TopicChatMessage:          keptFor(day),
	contracts.TopicAttendanceRecorded:   keptFor(7 * day),
	contracts.TopicAttendanceDeadLetter: keptFor(30 * day),
}

// EnsureTopics creates the missing topics and leaves existing ones alone.
func EnsureTopics(ctx context.Context, client *kgo.Client, replicationFactor int) error {
	administrator := kadm.NewClient(client)
	var problems []error
	for topic, settings := range topics {
		values := map[string]*string{}
		for name, value := range settings {
			values[name] = &value
		}
		if replicationFactor > 1 {
			values["min.insync.replicas"] = kadm.StringPtr(strconv.Itoa(replicationFactor - 1))
		}
		response, err := administrator.CreateTopic(ctx, partitions, int16(replicationFactor), values, topic)
		if err = errors.Join(err, response.Err); err != nil && !errors.Is(err, kerr.TopicAlreadyExists) {
			problems = append(problems, fmt.Errorf("topic %s: %w", topic, err))
		}
	}
	return errors.Join(problems...)
}
