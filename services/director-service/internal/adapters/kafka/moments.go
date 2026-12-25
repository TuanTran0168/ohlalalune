package kafka

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

// MomentGroup is shared by all Directors, so each partition is read once.
const MomentGroup = "director-moments"

type MomentRecorder interface {
	Record(ctx context.Context, moments []application.Moment) error
}

func NewMomentConsumer(brokers []string, group string, recorder MomentRecorder, logger *slog.Logger) (broker.GroupConsumer, error) {
	client, err := NewClient(brokers, broker.ConsumerOptions(group, contracts.TopicRoomMoment)...)
	return broker.GroupConsumer{
		Client: client, Handler: momentHandler{recorder}, DeadLetterTopic: contracts.TopicRoomMomentDeadLetter, Logger: logger,
		Check: func(record *kgo.Record) error { _, err := decodeMoment(record.Value); return err },
	}, err
}

type momentHandler struct{ recorder MomentRecorder }

func (handler momentHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	moments := make([]application.Moment, len(records))
	for index, record := range records {
		moment, err := decodeMoment(record.Value)
		if err != nil {
			return err
		}
		moments[index] = moment
	}
	ctx, cancel := context.WithTimeout(ctx, saveLimit)
	defer cancel()
	return handler.recorder.Record(ctx, moments)
}

func decodeMoment(body []byte) (application.Moment, error) {
	message, err := contracts.DecodeMessage[contracts.RoomMoment](body)
	if err != nil {
		return application.Moment{}, err
	}
	data := message.Data
	if _, err := uuid.Parse(data.ShowID); err != nil {
		return application.Moment{}, err
	}
	if data.AtMilliseconds <= 0 {
		return application.Moment{}, errors.New("a moment needs a time")
	}
	moment := contractmapping.ToMoment(data.ShowID, time.UnixMilli(data.AtMilliseconds), data.Pulse)
	if data.PerformanceID != "" {
		if _, err := uuid.Parse(data.PerformanceID); err != nil {
			return application.Moment{}, err
		}
		moment.PerformanceID = data.PerformanceID
	}
	return moment, nil
}
