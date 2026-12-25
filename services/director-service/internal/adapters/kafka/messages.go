package kafka

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

// MessageGroup is shared by all Directors, so each partition is counted once.
const MessageGroup = "director-message-count"

type MessageCounter interface {
	Count(ctx context.Context, topic string, partition int32, messages []application.SentMessage) error
}

// NewMessageConsumer counts what people say and passes nothing of it on. A message
// that cannot be read is only skipped: a dead letter would keep a private word
// for a month.
func NewMessageConsumer(brokers []string, group string, counter MessageCounter, logger *slog.Logger) (broker.GroupConsumer, error) {
	client, err := NewClient(brokers, broker.ConsumerOptions(group, contracts.TopicChatMessage)...)
	return broker.GroupConsumer{
		Client: client, Handler: messageHandler{counter, logger}, Logger: logger,
		Check: func(*kgo.Record) error { return nil },
	}, err
}

type messageHandler struct {
	counter MessageCounter
	logger  *slog.Logger
}

func (handler messageHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	messages := make([]application.SentMessage, 0, len(records))
	for _, record := range records {
		message, err := decodeSentMessage(record)
		if err != nil {
			handler.logger.Warn("a message was not counted", "partition", record.Partition, "offset", record.Offset)
			continue
		}
		if !message.isCompanion {
			messages = append(messages, message.SentMessage)
		}
	}
	ctx, cancel := context.WithTimeout(ctx, saveLimit)
	defer cancel()
	return handler.counter.Count(ctx, records[0].Topic, records[0].Partition, messages)
}

type sentMessage struct {
	application.SentMessage
	isCompanion bool
}

func decodeSentMessage(record *kgo.Record) (sentMessage, error) {
	message, err := contracts.DecodeMessage[contracts.ChatPosted](record.Value)
	if err != nil {
		return sentMessage{}, err
	}
	if _, err := uuid.Parse(message.Data.ShowID); err != nil {
		return sentMessage{}, err
	}
	entry := message.Data.Entry
	return sentMessage{
		SentMessage: application.SentMessage{Offset: record.Offset, ShowID: message.Data.ShowID, At: time.UnixMilli(entry.SentAtMilliseconds).UTC()},
		isCompanion: entry.IsCompanion,
	}, nil
}
