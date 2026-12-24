// Package outbox carries messages from a database to a broker. A message is
// written in the transaction of the change it announces, and a Relay sends it
// afterwards, so neither can happen without the other.
//
// Every service that uses it has this table:
//
//	CREATE TABLE outbox_messages (
//	    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
//	    shard        smallint NOT NULL,
//	    topic        text NOT NULL,
//	    message_key  text NOT NULL,
//	    payload      jsonb, -- NULL removes the key from a compacted topic
//	    created_at   timestamptz NOT NULL DEFAULT now(),
//	    published_at timestamptz
//	);
package outbox

import (
	"context"
	"hash/fnv"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/resilience"
)

type Message struct {
	ID      int64
	Topic   string
	Key     string
	Payload []byte // nil removes the key
}

// Publisher returns only after every message is stored by the broker.
type Publisher interface {
	Publish(ctx context.Context, messages []Message) error
}

// Shards may be raised at any time: messages already waiting keep the shard
// they were written with.
const Shards = 8

// Write stores a message. `connection` must be the transaction of the change.
func Write(ctx context.Context, connection database.Queryer, topic, key string, payload any) error {
	_, err := connection.Exec(ctx, `INSERT INTO outbox_messages (shard, topic, message_key, payload) VALUES ($1, $2, $3, $4)`,
		shardOf(key), topic, key, payload)
	return err
}

func shardOf(key string) int {
	hasher := fnv.New32a()
	_, _ = hasher.Write([]byte(key))
	return int(hasher.Sum32() % Shards)
}

const (
	pollEvery = 200 * time.Millisecond
	batchSize = 200
	sendLimit = 15 * time.Second
	// lockSpace keeps these advisory locks apart from any other use.
	lockSpace = 0x6F686C61
)

var backoff = resilience.Backoff{First: pollEvery, Longest: 5 * time.Second}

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
		wait := pollEvery
		switch {
		case err != nil && ctx.Err() == nil:
			relay.Logger.Warn("outbox messages are waiting", "shard", relay.Shard, "error", err)
			wait = pollEvery + backoff.Delay(failures)
			failures++
		case sent == batchSize:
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
	ctx, cancel := context.WithTimeout(ctx, sendLimit)
	defer cancel()
	err = pgx.BeginFunc(ctx, relay.Pool, func(transaction pgx.Tx) error {
		var isMine bool
		if err := transaction.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock($1, $2)`, lockSpace, relay.Shard).Scan(&isMine); err != nil || !isMine {
			return err
		}
		rows, err := transaction.Query(ctx,
			`SELECT id, topic, message_key, payload FROM outbox_messages WHERE shard = $1 AND published_at IS NULL ORDER BY id LIMIT $2`, relay.Shard, batchSize)
		if err != nil {
			return err
		}
		messages, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Message])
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

type Cleaner struct{ Pool *pgxpool.Pool }

func (cleaner Cleaner) DeletePublished(ctx context.Context, before time.Time) (int64, error) {
	result, err := cleaner.Pool.Exec(ctx, `DELETE FROM outbox_messages WHERE published_at < $1`, before)
	return result.RowsAffected(), err
}
