package kafka

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/resilience"
)

const (
	recordsPerPoll     = 1000
	attendancesPerSave = 500
	saveAttempts       = 3
	saveLimit          = 10 * time.Second
)

// AttendanceGroup is shared by all Directors, so each partition is read once.
const AttendanceGroup = "director-attendance"

var saveBackoff = resilience.Backoff{First: 200 * time.Millisecond, Longest: 2 * time.Second}

// AttendanceConsumer shares the partitions with the other instances and works
// on the ones it has in parallel. Offsets are committed after the database
// has the data, so a crash repeats work instead of losing it.
type AttendanceConsumer struct {
	client *kgo.Client
	store  application.AttendanceStore
	logger *slog.Logger
}

func NewAttendanceConsumer(brokers []string, group string, store application.AttendanceStore, logger *slog.Logger) (*AttendanceConsumer, error) {
	client, err := NewClient(brokers,
		kgo.ConsumerGroup(group),
		kgo.ConsumeTopics(contracts.TopicAttendanceRecorded),
		kgo.ConsumeResetOffset(kgo.NewOffset().AtStart()),
		kgo.DisableAutoCommit(),
		kgo.BlockRebalanceOnPoll(),
	)
	if err != nil {
		return nil, err
	}
	return &AttendanceConsumer{client: client, store: store, logger: logger}, nil
}

func (consumer *AttendanceConsumer) Run(ctx context.Context) error {
	defer consumer.client.CloseAllowingRebalance()
	for failures := 0; ctx.Err() == nil; {
		fetches := consumer.client.PollRecords(ctx, recordsPerPoll)
		if ctx.Err() != nil {
			return nil
		}
		fetches.EachError(func(topic string, partition int32, err error) {
			consumer.logger.Warn("attendance cannot be read", "topic", topic, "partition", partition, "error", err)
		})
		if err := consumer.save(ctx, fetches); err != nil {
			// Nothing was committed. Going back makes the next poll return the
			// same records.
			consumer.logger.Warn("attendance could not be saved yet", "error", err)
			consumer.client.SetOffsets(startOf(fetches))
			consumer.client.AllowRebalance()
			saveBackoff.Wait(ctx, failures)
			failures++
			continue
		}
		failures = 0
		if err := consumer.client.CommitUncommittedOffsets(ctx); err != nil && ctx.Err() == nil {
			consumer.logger.Warn("attendance offsets could not be committed", "error", err)
		}
		consumer.client.AllowRebalance()
	}
	return nil
}

func startOf(fetches kgo.Fetches) map[string]map[int32]kgo.EpochOffset {
	offsets := map[string]map[int32]kgo.EpochOffset{}
	fetches.EachPartition(func(partition kgo.FetchTopicPartition) {
		if len(partition.Records) == 0 {
			return
		}
		if offsets[partition.Topic] == nil {
			offsets[partition.Topic] = map[int32]kgo.EpochOffset{}
		}
		first := partition.Records[0]
		offsets[partition.Topic][partition.Partition] = kgo.EpochOffset{Epoch: first.LeaderEpoch, Offset: first.Offset}
	})
	return offsets
}

func (consumer *AttendanceConsumer) save(ctx context.Context, fetches kgo.Fetches) error {
	var (
		waitGroup sync.WaitGroup
		mutex     sync.Mutex
		problems  []error
	)
	fetches.EachPartition(func(partition kgo.FetchTopicPartition) {
		waitGroup.Go(func() {
			if err := consumer.savePartition(ctx, partition.Records); err != nil {
				mutex.Lock()
				defer mutex.Unlock()
				problems = append(problems, err)
			}
		})
	})
	waitGroup.Wait()
	return errors.Join(problems...)
}

func (consumer *AttendanceConsumer) savePartition(ctx context.Context, records []*kgo.Record) error {
	var batch []application.Attendance
	for _, record := range records {
		attendances, err := decodeAttendance(record.Value)
		if err != nil {
			if err := consumer.setAside(ctx, record, err); err != nil {
				return err
			}
			continue
		}
		batch = append(batch, attendances...)
	}
	for start := 0; start < len(batch); start += attendancesPerSave {
		part := batch[start:min(start+attendancesPerSave, len(batch))]
		if err := consumer.saveWithRetry(ctx, part); err != nil {
			return err
		}
	}
	return nil
}

func (consumer *AttendanceConsumer) saveWithRetry(ctx context.Context, attendances []application.Attendance) (err error) {
	for attempt := range saveAttempts {
		if err = consumer.record(ctx, attendances); err == nil || !saveBackoff.Wait(ctx, attempt) {
			return err
		}
	}
	return err
}

func (consumer *AttendanceConsumer) record(ctx context.Context, attendances []application.Attendance) error {
	ctx, cancel := context.WithTimeout(ctx, saveLimit)
	defer cancel()
	return consumer.store.Record(ctx, attendances)
}

// setAside keeps a message nobody can read for an operator, so that it does not
// block the ones behind it.
func (consumer *AttendanceConsumer) setAside(ctx context.Context, record *kgo.Record, reason error) error {
	consumer.logger.Error("an attendance message was set aside", "partition", record.Partition, "offset", record.Offset, "error", reason)
	ctx, cancel := context.WithTimeout(ctx, saveLimit)
	defer cancel()
	return consumer.client.ProduceSync(ctx, &kgo.Record{
		Topic: contracts.TopicAttendanceDeadLetter, Key: record.Key, Value: record.Value,
		Headers: []kgo.RecordHeader{{Key: "reason", Value: []byte(reason.Error())}},
	}).FirstErr()
}

func decodeAttendance(body []byte) ([]application.Attendance, error) {
	message, err := contracts.DecodeMessage[contracts.AttendanceRecorded](body)
	if err != nil {
		return nil, err
	}
	recorded := message.Data
	for _, identifier := range append([]string{recorded.ShowID, recorded.PerformanceID}, recorded.GuestIDs...) {
		if _, err := uuid.Parse(identifier); err != nil {
			return nil, err
		}
	}
	attendances := make([]application.Attendance, len(recorded.GuestIDs))
	for index, guestID := range recorded.GuestIDs {
		attendances[index] = application.Attendance{ShowID: recorded.ShowID, GuestID: guestID, SegmentID: recorded.SegmentID, PerformanceID: recorded.PerformanceID}
	}
	return attendances, nil
}
