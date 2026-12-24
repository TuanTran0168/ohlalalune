package kafka

import (
	"context"
	"time"

	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/postgres"
)

const deliveryTimeout = 4 * time.Second // shorter than an idle database transaction may be

// NewClient writes with acks=all and idempotence, the defaults of franz-go.
func NewClient(brokers []string, options ...kgo.Opt) (*kgo.Client, error) {
	return kgo.NewClient(append([]kgo.Opt{
		kgo.SeedBrokers(brokers...),
		kgo.ClientID("director-service"),
		kgo.RecordDeliveryTimeout(deliveryTimeout),
		kgo.ProducerLinger(0),
	}, options...)...)
}

type Publisher struct{ Client *kgo.Client }

func (publisher Publisher) Publish(ctx context.Context, messages []postgres.OutboxMessage) error {
	records := make([]*kgo.Record, len(messages))
	for index, message := range messages {
		records[index] = &kgo.Record{Topic: message.Topic, Key: []byte(message.Key), Value: message.Payload}
	}
	return publisher.Client.ProduceSync(ctx, records...).FirstErr()
}
