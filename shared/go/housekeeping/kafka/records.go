// Package kafka removes old records from topics. Kafka does so by itself, but only
// when a whole file of the log is old, which in a quiet topic takes twice as long.
package kafka

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/twmb/franz-go/pkg/kadm"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
)

func Kinds(client *kgo.Client) housekeeping.Kinds {
	return housekeeping.Kinds{"kafka.delete_records": func(rule housekeeping.Rule) (housekeeping.Work, error) {
		var options struct {
			Topics []string `yaml:"topics"`
		}
		err := errors.Join(rule.NeedsAge(), rule.Options(&options))
		if len(options.Topics) == 0 {
			err = errors.Join(err, errors.New("`topics` is missing"))
		}
		return func(ctx context.Context, before time.Time) (int64, error) {
			return deleteRecords(ctx, kadm.NewClient(client), options.Topics, before)
		}, err
	}}
}

func deleteRecords(ctx context.Context, administrator *kadm.Client, topics []string, before time.Time) (removed int64, err error) {
	if err := refuseCompacted(ctx, administrator, topics); err != nil {
		return 0, err
	}
	first, err := administrator.ListStartOffsets(ctx, topics...)
	if err = errors.Join(err, first.Error()); err != nil {
		return 0, err
	}
	// Where everything is old, this is the end of the partition.
	recent, err := administrator.ListOffsetsAfterMilli(ctx, before.UnixMilli(), topics...)
	if err = errors.Join(err, recent.Error()); err != nil {
		return 0, err
	}
	upTo := recent.Offsets()
	if err := keepUnread(ctx, administrator, upTo); err != nil {
		return 0, err
	}
	upTo.KeepFunc(func(offset kadm.Offset) bool {
		start, _ := first.Lookup(offset.Topic, offset.Partition)
		removed += max(0, offset.At-start.Offset)
		return offset.At > start.Offset
	})
	if removed == 0 {
		return 0, nil
	}
	answers, err := administrator.DeleteRecords(ctx, upTo)
	if err = errors.Join(err, answers.Error()); err != nil {
		return 0, err
	}
	return removed, nil
}

// refuseCompacted protects topics that hold the newest state of every key: there an
// old record may be the only one.
func refuseCompacted(ctx context.Context, administrator *kadm.Client, topics []string) error {
	described, err := administrator.DescribeTopicConfigs(ctx, topics...)
	if err != nil {
		return err
	}
	var problems []error
	for _, topic := range described {
		if topic.Err != nil {
			problems = append(problems, fmt.Errorf("topic %s: %w", topic.Name, topic.Err))
		}
		for _, setting := range topic.Configs {
			if setting.Key == "cleanup.policy" && strings.Contains(setting.MaybeValue(), "compact") {
				problems = append(problems, fmt.Errorf("topic %s keeps the newest record of every key, which may be an old one", topic.Name))
			}
		}
	}
	return errors.Join(problems...)
}

// keepUnread moves the offsets back to where the slowest group of readers is.
func keepUnread(ctx context.Context, administrator *kadm.Client, upTo kadm.Offsets) error {
	groups, err := administrator.ListGroups(ctx)
	if err != nil || len(groups) == 0 {
		return err
	}
	committed := administrator.FetchManyOffsets(ctx, groups.Groups()...)
	if err := committed.Error(); err != nil {
		return err
	}
	for _, group := range committed {
		group.Fetched.Each(func(read kadm.OffsetResponse) {
			offset, isWanted := upTo.Lookup(read.Topic, read.Partition)
			if isWanted && read.At >= 0 && read.At < offset.At {
				offset.At = read.At
				// Not with Add, which only ever moves an offset forward.
				upTo[read.Topic][read.Partition] = offset
			}
		})
	}
	return nil
}
