// Package kafka brings jobs to the workshop and tells how they went.
package kafka

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

const (
	clientID = "media-service"
	day      = 24 * time.Hour
	// JobGroup is shared by all instances, so each job is done once.
	JobGroup = "media-jobs"
	// A new instance waits until the others have finished what they are doing.
	rebalanceTimeout = application.JobLimit + time.Minute
	// One job uses every core already.
	jobsAtOnce = 1
)

var topics = map[string]broker.TopicSettings{
	contracts.TopicMediaCommand:    broker.KeptFor(7 * day),
	contracts.TopicMediaEvent:      broker.KeptFor(7 * day),
	contracts.TopicMediaDeadLetter: broker.KeptFor(30 * day),
}

func NewClient(brokers []string, options ...kgo.Opt) (*kgo.Client, error) {
	return broker.NewClient(brokers, clientID, options...)
}

func EnsureTopics(ctx context.Context, client *kgo.Client, replicationFactor int) error {
	return broker.EnsureTopics(ctx, client, replicationFactor, topics)
}

// Preparer is the use case this adapter drives.
type Preparer interface {
	Execute(ctx context.Context, job application.Job) (application.Result, error)
}

func NewJobConsumer(brokers []string, group string, prepare Preparer, metrics Metrics, logger *slog.Logger) (broker.GroupConsumer, error) {
	options := append(broker.ConsumerOptions(group, contracts.TopicMediaCommand), kgo.RebalanceTimeout(rebalanceTimeout))
	client, err := NewClient(brokers, options...)
	return broker.GroupConsumer{
		Client: client, Handler: jobHandler{client, prepare, metrics, logger}, DeadLetterTopic: contracts.TopicMediaDeadLetter, Logger: logger,
		Check: func(record *kgo.Record) error { _, err := decodeJob(record.Value); return err }, RecordsPerPoll: jobsAtOnce,
	}, err
}

type Metrics struct{ Jobs *prometheus.HistogramVec }

func NewMetrics(registry prometheus.Registerer) Metrics {
	jobs := prometheus.NewHistogramVec(prometheus.HistogramOpts{
		Name: "media_job_seconds", Help: "How long recordings took, by outcome.", Buckets: []float64{1, 5, 15, 30, 60, 120, 300, 600, 900},
	}, []string{"outcome"})
	registry.MustRegister(jobs)
	return Metrics{jobs}
}

type jobHandler struct {
	client  *kgo.Client
	prepare Preparer
	metrics Metrics
	logger  *slog.Logger
}

func (handler jobHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	for _, record := range records {
		job, err := decodeJob(record.Value)
		if err != nil {
			return err
		}
		if !time.Now().Before(job.ExpiresAt) {
			// Still answered, so that files of an earlier attempt can be deleted.
			handler.logger.Warn("nobody waits for this recording any more", "recordingId", job.RecordingID)
			if err := handler.answer(ctx, application.Refuse(job, recording.Broken)); err != nil {
				return err
			}
			continue
		}
		if err := handler.carryOut(ctx, job); err != nil {
			return err
		}
	}
	return nil
}

func (handler jobHandler) carryOut(ctx context.Context, job application.Job) error {
	startedAt := time.Now()
	result, err := handler.prepare.Execute(ctx, job)
	if err != nil {
		return err
	}
	outcome := contracts.MediaReady
	if result.Refusal != recording.Accepted {
		outcome = string(result.Refusal)
	}
	handler.metrics.Jobs.WithLabelValues(outcome).Observe(time.Since(startedAt).Seconds())
	handler.logger.Info("a recording is done", "recordingId", job.RecordingID, "outcome", outcome, "took", time.Since(startedAt).Round(time.Millisecond).String())
	return handler.answer(ctx, result)
}

func (handler jobHandler) answer(ctx context.Context, result application.Result) error {
	body, err := json.Marshal(contracts.Message[contracts.MediaEvent]{
		MessageID: uuid.Must(uuid.NewV7()).String(), SchemaVersion: contracts.SchemaVersion, OccurredAtMilliseconds: time.Now().UnixMilli(), Data: eventOf(result),
	})
	if err != nil {
		return err
	}
	// The job is only counted as done after this, so an answer is never lost.
	return handler.client.ProduceSync(ctx, &kgo.Record{Topic: contracts.TopicMediaEvent, Key: []byte(result.RecordingID), Value: body}).FirstErr()
}

func eventOf(result application.Result) contracts.MediaEvent {
	event := contracts.MediaEvent{RecordingID: result.RecordingID, ExpiresAtMilliseconds: result.ExpiresAt.UnixMilli()}
	if result.Refusal != recording.Accepted {
		event.Outcome, event.FailureReason = contracts.MediaFailed, string(result.Refusal)
		return event
	}
	event.Outcome, event.Kind = contracts.MediaReady, string(result.Kind)
	event.DurationMilliseconds, event.SizeBytes = result.Duration.Milliseconds(), result.Bytes
	event.PlayableKey, event.VoiceTrackKey = result.PlayableKey, result.VoiceTrackKey
	return event
}

func decodeJob(body []byte) (application.Job, error) {
	message, err := contracts.DecodeMessage[contracts.MediaCommand](body)
	if err != nil {
		return application.Job{}, err
	}
	data := message.Data
	job := application.Job{RecordingID: data.RecordingID, OriginalKey: data.OriginalKey, ExpiresAt: time.UnixMilli(data.ExpiresAtMilliseconds)}
	if job.OriginalKey == "" {
		return job, errors.New("a job needs a file")
	}
	// The names of the results are made from it.
	_, err = uuid.Parse(job.RecordingID)
	return job, err
}
