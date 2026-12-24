package postgres

import (
	"context"
	"hash/fnv"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/moderation"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/shared/go/resilience"
)

// OutboxShards may be raised at any time: messages already waiting keep the
// shard they were written with.
const OutboxShards = 8

// outbox writes announcements next to the change they announce, in the same
// transaction. A Relay sends them to Kafka afterwards.
type outbox struct {
	database    queryer
	identifiers application.IdentifierGenerator
	clock       application.Clock
}

func (box outbox) ShowChanged(ctx context.Context, timeline show.Timeline) error {
	return announce(ctx, box, contracts.TopicShowTimeline, timeline.ShowID, contractmapping.Timeline(timeline))
}

func (box outbox) ShowRetired(ctx context.Context, showID string) error {
	return box.insert(ctx, contracts.TopicShowTimeline, showID, nil)
}

func (box outbox) TableChanged(ctx context.Context, table seating.Table) error {
	return announce(ctx, box, contracts.TopicTableState, tableKey(table.ShowID, table.ID), contractmapping.Table(table))
}

func (box outbox) TableRetired(ctx context.Context, showID, tableID string) error {
	return box.insert(ctx, contracts.TopicTableState, tableKey(showID, tableID), nil)
}

func (box outbox) ModerationChanged(ctx context.Context, state moderation.State) error {
	return announce(ctx, box, contracts.TopicModerationState, state.GuestID, contractmapping.Moderation(state))
}

func tableKey(showID, tableID string) string { return showID + ":" + tableID }

func announce[Data any](ctx context.Context, box outbox, topic, key string, data Data) error {
	return box.insert(ctx, topic, key, contracts.Message[Data]{
		MessageID: box.identifiers.NewID(), SchemaVersion: contracts.SchemaVersion,
		OccurredAtMilliseconds: box.clock.Now().UnixMilli(), Data: data,
	})
}

func (box outbox) insert(ctx context.Context, topic, key string, payload any) error {
	_, err := box.database.Exec(ctx, `INSERT INTO outbox_messages (shard, topic, message_key, payload) VALUES ($1, $2, $3, $4)`,
		shardOf(key), topic, key, payload)
	return err
}

func shardOf(key string) int {
	hasher := fnv.New32a()
	_, _ = hasher.Write([]byte(key))
	return int(hasher.Sum32() % OutboxShards)
}

type OutboxMessage struct {
	ID      int64
	Topic   string
	Key     string
	Payload []byte // nil removes the key
}

// Publisher returns only after every message is stored by the broker.
type Publisher interface {
	Publish(ctx context.Context, messages []OutboxMessage) error
}

const (
	relayPollEvery = 200 * time.Millisecond
	relayBatch     = 200
	// relayLockSpace keeps these advisory locks apart from any other use.
	relayLockSpace = 0x6F686C61
)

var relayBackoff = resilience.Backoff{First: relayPollEvery, Longest: 5 * time.Second}

// Relay sends the messages of one shard in the order they were written. It
// stops at a message that cannot be sent, because skipping it would let an
// older state overwrite a newer one.
type Relay struct {
	Pool      *pgxpool.Pool
	Publisher Publisher
	Logger    *slog.Logger
	Shard     int
}

func (relay Relay) Run(ctx context.Context) error {
	failures := 0
	for ctx.Err() == nil {
		sent, err := relay.SendBatch(ctx)
		wait := relayPollEvery
		switch {
		case err != nil && ctx.Err() == nil:
			relay.Logger.Warn("outbox messages are waiting", "shard", relay.Shard, "error", err)
			wait = relayPollEvery + relayBackoff.Delay(failures)
			failures++
		case sent == relayBatch:
			failures, wait = 0, 0
		default:
			failures = 0
		}
		if !resilience.Sleep(ctx, wait) {
			break
		}
	}
	return nil
}

func (relay Relay) SendBatch(ctx context.Context) (sent int, err error) {
	err = pgx.BeginFunc(ctx, relay.Pool, func(transaction pgx.Tx) error {
		var isMine bool
		if err := transaction.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock($1, $2)`, relayLockSpace, relay.Shard).Scan(&isMine); err != nil || !isMine {
			return err
		}
		rows, err := transaction.Query(ctx,
			`SELECT id, topic, message_key, payload FROM outbox_messages WHERE shard = $1 AND published_at IS NULL ORDER BY id LIMIT $2`, relay.Shard, relayBatch)
		if err != nil {
			return err
		}
		messages, err := pgx.CollectRows(rows, pgx.RowToStructByPos[OutboxMessage])
		if err != nil || len(messages) == 0 {
			return err
		}
		if err := relay.Publisher.Publish(ctx, messages); err != nil {
			return err
		}
		identifiers := make([]int64, len(messages))
		for index, message := range messages {
			identifiers[index] = message.ID
		}
		sent = len(messages)
		_, err = transaction.Exec(ctx, `UPDATE outbox_messages SET published_at = now() WHERE id = ANY($1)`, identifiers)
		return err
	})
	return sent, err
}

type OutboxCleaner struct{ Pool *pgxpool.Pool }

func (cleaner OutboxCleaner) DeletePublished(ctx context.Context, before time.Time) (int64, error) {
	result, err := cleaner.Pool.Exec(ctx, `DELETE FROM outbox_messages WHERE published_at < $1`, before)
	return result.RowsAffected(), err
}
