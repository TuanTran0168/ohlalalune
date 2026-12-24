// Package broker connects a service to Kafka.
package broker

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/twmb/franz-go/pkg/kadm"
	"github.com/twmb/franz-go/pkg/kerr"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

const deliveryTimeout = 4 * time.Second // shorter than an idle database transaction may be

// NewClient writes with acks=all and idempotence, the defaults of franz-go.
func NewClient(brokers []string, clientID string, options ...kgo.Opt) (*kgo.Client, error) {
	return kgo.NewClient(append([]kgo.Opt{
		kgo.SeedBrokers(brokers...),
		kgo.ClientID(clientID),
		kgo.RecordDeliveryTimeout(deliveryTimeout),
		kgo.ProducerLinger(0),
	}, options...)...)
}

type Publisher struct{ Client *kgo.Client }

func (publisher Publisher) Publish(ctx context.Context, messages []outbox.Message) error {
	records := make([]*kgo.Record, len(messages))
	for index, message := range messages {
		records[index] = &kgo.Record{Topic: message.Topic, Key: []byte(message.Key), Value: message.Payload}
	}
	return publisher.Client.ProduceSync(ctx, records...).FirstErr()
}

// partitions starts wide on purpose: raising it later would move keys to other
// partitions and break their order.
const partitions = 12

type TopicSettings map[string]string

// Compacted keeps the newest message of every key.
func Compacted() TopicSettings { return TopicSettings{"cleanup.policy": "compact"} }

func KeptFor(duration time.Duration) TopicSettings {
	return TopicSettings{"cleanup.policy": "delete", "retention.ms": strconv.FormatInt(duration.Milliseconds(), 10)}
}

// EnsureTopics creates the missing topics and leaves existing ones alone.
func EnsureTopics(ctx context.Context, client *kgo.Client, replicationFactor int, topics map[string]TopicSettings) error {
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
