package broker

import (
	"cmp"
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/TuanTran0168/ohlalalune/shared/go/resilience"
)

const (
	usualRecordsPerPoll = 1000
	setAsideLimit       = 10 * time.Second
)

var retryBackoff = resilience.Backoff{First: 200 * time.Millisecond, Longest: 5 * time.Second}

// Handler works through one batch of a partition, in order. It must accept
// messages it has already seen. When it fails, the batch comes again.
type Handler interface {
	Handle(ctx context.Context, records []*kgo.Record) error
}

// GroupConsumer shares the partitions of a topic with the other instances of a
// service and works on the ones it has in parallel. Offsets are committed after
// the work is done, so a crash repeats work instead of losing it.
type GroupConsumer struct {
	Client          *kgo.Client
	Handler         Handler
	DeadLetterTopic string
	Logger          *slog.Logger
	// Check reports why a message is unreadable. Such a message is set aside for
	// an operator, so that it does not block the ones behind it.
	Check func(*kgo.Record) error
	// RecordsPerPoll is for work that takes minutes: with 1, an instance takes
	// only what it does right away. Zero means a batch for quick work.
	RecordsPerPoll int
}

// ConsumerOptions are the settings GroupConsumer relies on.
func ConsumerOptions(group, topic string) []kgo.Opt {
	return []kgo.Opt{
		kgo.ConsumerGroup(group),
		kgo.ConsumeTopics(topic),
		kgo.ConsumeResetOffset(kgo.NewOffset().AtStart()),
		kgo.DisableAutoCommit(),
		kgo.BlockRebalanceOnPoll(),
	}
}

func (consumer GroupConsumer) Run(ctx context.Context) error {
	defer consumer.Client.CloseAllowingRebalance()
	for failures := 0; ctx.Err() == nil; {
		fetches := consumer.Client.PollRecords(ctx, cmp.Or(consumer.RecordsPerPoll, usualRecordsPerPoll))
		if ctx.Err() != nil {
			return nil
		}
		fetches.EachError(func(topic string, partition int32, err error) {
			consumer.Logger.Warn("messages cannot be read", "topic", topic, "partition", partition, "error", err)
		})
		done, unfinished := consumer.work(ctx, fetches)
		if len(done) > 0 {
			if err := consumer.Client.CommitRecords(ctx, done...); err != nil && ctx.Err() == nil {
				consumer.Logger.Warn("offsets could not be committed", "error", err)
			}
		}
		if len(unfinished) == 0 {
			failures = 0
			consumer.Client.AllowRebalance()
			continue
		}
		// Going back makes the next poll return the same records.
		consumer.Client.SetOffsets(unfinished)
		consumer.Client.AllowRebalance()
		retryBackoff.Wait(ctx, failures)
		failures++
	}
	return nil
}

// work returns the last record of every finished partition, and where the
// others have to start again.
func (consumer GroupConsumer) work(ctx context.Context, fetches kgo.Fetches) (done []*kgo.Record, unfinished map[string]map[int32]kgo.EpochOffset) {
	var (
		waitGroup sync.WaitGroup
		mutex     sync.Mutex
	)
	unfinished = map[string]map[int32]kgo.EpochOffset{}
	fetches.EachPartition(func(partition kgo.FetchTopicPartition) {
		if len(partition.Records) == 0 {
			return
		}
		waitGroup.Go(func() {
			err := consumer.workOn(ctx, partition.Records)
			mutex.Lock()
			defer mutex.Unlock()
			if err == nil {
				done = append(done, partition.Records[len(partition.Records)-1])
				return
			}
			consumer.Logger.Warn("messages will be tried again", "topic", partition.Topic, "partition", partition.Partition, "error", err)
			if unfinished[partition.Topic] == nil {
				unfinished[partition.Topic] = map[int32]kgo.EpochOffset{}
			}
			first := partition.Records[0]
			unfinished[partition.Topic][partition.Partition] = kgo.EpochOffset{Epoch: first.LeaderEpoch, Offset: first.Offset}
		})
	})
	waitGroup.Wait()
	return done, unfinished
}

func (consumer GroupConsumer) workOn(ctx context.Context, records []*kgo.Record) error {
	readable := make([]*kgo.Record, 0, len(records))
	for _, record := range records {
		if reason := consumer.Check(record); reason != nil {
			if err := consumer.setAside(ctx, record, reason); err != nil {
				return err
			}
			continue
		}
		readable = append(readable, record)
	}
	if len(readable) == 0 {
		return nil
	}
	return consumer.Handler.Handle(ctx, readable)
}

func (consumer GroupConsumer) setAside(ctx context.Context, record *kgo.Record, reason error) error {
	consumer.Logger.Error("a message was set aside", "topic", record.Topic, "partition", record.Partition, "offset", record.Offset, "error", reason)
	ctx, cancel := context.WithTimeout(ctx, setAsideLimit)
	defer cancel()
	return consumer.Client.ProduceSync(ctx, &kgo.Record{
		Topic: consumer.DeadLetterTopic, Key: record.Key, Value: record.Value,
		Headers: []kgo.RecordHeader{{Key: "reason", Value: []byte(reason.Error())}},
	}).FirstErr()
}
