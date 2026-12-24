package kafka

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

// MediaGroup is shared by all Directors, so each answer is read once.
const MediaGroup = "director-media-events"

// Archive is the part of the recordings that listens to the media service.
type Archive interface {
	Settle(ctx context.Context, answer application.Preparation) error
}

func NewMediaConsumer(brokers []string, group string, archive Archive, logger *slog.Logger) (broker.GroupConsumer, error) {
	client, err := NewClient(brokers, broker.ConsumerOptions(group, contracts.TopicMediaEvent)...)
	return broker.GroupConsumer{
		Client: client, Handler: mediaHandler{archive}, DeadLetterTopic: contracts.TopicMediaDeadLetter, Logger: logger,
		Check: func(record *kgo.Record) error { _, err := decodePreparation(record.Value); return err },
	}, err
}

type mediaHandler struct{ archive Archive }

func (handler mediaHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	for _, record := range records {
		answer, err := decodePreparation(record.Value)
		if err != nil {
			return err
		}
		if err := handler.settle(ctx, answer); err != nil {
			return err
		}
	}
	return nil
}

func (handler mediaHandler) settle(ctx context.Context, answer application.Preparation) error {
	ctx, cancel := context.WithTimeout(ctx, settleLimit)
	defer cancel()
	return handler.archive.Settle(ctx, answer)
}

func decodePreparation(body []byte) (application.Preparation, error) {
	message, err := contracts.DecodeMessage[contracts.MediaEvent](body)
	if err != nil {
		return application.Preparation{}, err
	}
	data := message.Data
	answer := application.Preparation{RecordingID: data.RecordingID, Attempt: time.UnixMilli(data.ExpiresAtMilliseconds), Failure: recording.FailureReason(data.FailureReason)}
	if _, err := uuid.Parse(data.RecordingID); err != nil {
		return answer, err
	}
	switch data.Outcome {
	case contracts.MediaFailed:
		if answer.Failure == "" {
			return answer, errors.New("a failure needs a reason")
		}
	case contracts.MediaReady:
		answer.Failure = ""
		answer.Published = recording.Published{
			Kind: recording.Kind(data.Kind), Duration: time.Duration(data.DurationMilliseconds) * time.Millisecond,
			Bytes: data.SizeBytes, PlayableKey: data.PlayableKey, VoiceTrackKey: data.VoiceTrackKey,
		}
		isPlayable := answer.Published.Kind == recording.Audio || answer.Published.Kind == recording.Video
		if !isPlayable || data.DurationMilliseconds <= 0 || data.SizeBytes <= 0 || data.PlayableKey == "" {
			return answer, fmt.Errorf("recording %s is ready, but cannot be played", data.RecordingID)
		}
	default:
		return answer, fmt.Errorf("unknown outcome %q", data.Outcome)
	}
	return answer, nil
}
