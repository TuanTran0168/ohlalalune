// Package kafka is what the Director says to Kafka and hears from it.
package kafka

import (
	"context"
	"time"

	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

const (
	clientID = "director-service"
	day      = 24 * time.Hour
)

var topics = map[string]broker.TopicSettings{
	contracts.TopicShowTimeline:         broker.Compacted(),
	contracts.TopicTableState:           broker.Compacted(),
	contracts.TopicModerationState:      broker.Compacted(),
	contracts.TopicChatMessage:          broker.KeptFor(7 * day),
	contracts.TopicAttendanceRecorded:   broker.KeptFor(7 * day),
	contracts.TopicAttendanceDeadLetter: broker.KeptFor(30 * day),
	contracts.TopicRoomMoment:           broker.KeptFor(7 * day),
	contracts.TopicRoomMomentDeadLetter: broker.KeptFor(30 * day),
	contracts.TopicWalletCommand:        broker.KeptFor(7 * day),
	contracts.TopicWalletEvent:          broker.KeptFor(7 * day),
	contracts.TopicWalletDeadLetter:     broker.KeptFor(30 * day),
	contracts.TopicPaymentCommand:       broker.KeptFor(7 * day),
	contracts.TopicPaymentEvent:         broker.KeptFor(7 * day),
	contracts.TopicPaymentDeadLetter:    broker.KeptFor(30 * day),
	contracts.TopicMediaCommand:         broker.KeptFor(7 * day),
	contracts.TopicMediaEvent:           broker.KeptFor(7 * day),
	contracts.TopicMediaDeadLetter:      broker.KeptFor(30 * day),
}

func NewClient(brokers []string, options ...kgo.Opt) (*kgo.Client, error) {
	return broker.NewClient(brokers, clientID, options...)
}

func EnsureTopics(ctx context.Context, client *kgo.Client, replicationFactor int) error {
	return broker.EnsureTopics(ctx, client, replicationFactor, topics)
}
