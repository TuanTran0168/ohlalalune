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

type MessageRecorder interface {
	Record(ctx context.Context, topic string, partition int32, messages []application.SentMessage) error
}

// NewMessageConsumer records what people say. A message that cannot be read is
// only skipped: a dead letter would show a private word to whoever repairs it.
func NewMessageConsumer(brokers []string, group string, recorder MessageRecorder, logger *slog.Logger) (broker.GroupConsumer, error) {
	client, err := NewClient(brokers, broker.ConsumerOptions(group, contracts.TopicChatMessage)...)
	return broker.GroupConsumer{
		Client: client, Handler: messageHandler{recorder, logger}, Logger: logger,
		Check: func(*kgo.Record) error { return nil },
	}, err
}

type messageHandler struct {
	recorder MessageRecorder
	logger   *slog.Logger
}

func (handler messageHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	messages := make([]application.SentMessage, 0, len(records))
	for _, record := range records {
		message, err := decodeSentMessage(record)
		if err != nil {
			handler.logger.Warn("a message was not recorded", "partition", record.Partition, "offset", record.Offset)
			continue
		}
		if !message.isCompanion {
			messages = append(messages, message.SentMessage)
		}
	}
	ctx, cancel := context.WithTimeout(ctx, saveLimit)
	defer cancel()
	return handler.recorder.Record(ctx, records[0].Topic, records[0].Partition, messages)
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
	entry := message.Data.Entry
	for _, identifier := range []string{message.Data.ShowID, entry.ChatMessageID, entry.GuestID} {
		if err := uuid.Validate(identifier); err != nil {
			return sentMessage{}, err
		}
	}
	return sentMessage{
		SentMessage: application.SentMessage{
			Offset: record.Offset, ID: entry.ChatMessageID, ShowID: message.Data.ShowID, ChannelID: message.Data.ChannelID,
			AuthorID: entry.GuestID, Text: entry.Text, At: time.UnixMilli(entry.SentAtMilliseconds).UTC(),
		},
		isCompanion: entry.IsCompanion,
	}, nil
}
