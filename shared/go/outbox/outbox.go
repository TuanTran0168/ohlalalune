// Package outbox carries messages from a database to a broker. A message is
// written in the transaction of the change it announces, and a Delivery sends it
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
	"sync"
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

// Write stores a message. `connection` must be the transaction of the change; the
// one of Bell.Transact sends it at once, and after any other the sweep finds it.
func Write(ctx context.Context, connection database.Queryer, topic, key string, payload any) error {
	shard := shardOf(key)
	_, err := connection.Exec(ctx, `INSERT INTO outbox_messages (shard, topic, message_key, payload) VALUES ($1, $2, $3, $4)`,
		shard, topic, key, payload)
	if noted, isNoted := connection.(notedTransaction); isNoted && err == nil {
		noted.note(shard)
	}
	return err
}

func shardOf(key string) int {
	hasher := fnv.New32a()
	_, _ = hasher.Write([]byte(key))
	return int(hasher.Sum32() % Shards)
}

const (
	batchSize = 200
	sendLimit = 15 * time.Second
	// sweepEvery is how long a message may wait for which nobody rang: another
	// instance wrote it and stopped, or a command did.
	sweepEvery = 5 * time.Second
	sweepLimit = 5 * time.Second
	// lockSpace keeps these advisory locks apart from any other use.
	lockSpace = 0x6F686C61
)

var (
	afterFailure = resilience.Backoff{First: 200 * time.Millisecond, Longest: 5 * time.Second}
	// whileTaken is short, because the other instance is only sending a batch.
	whileTaken = resilience.Backoff{First: 20 * time.Millisecond, Longest: time.Second}
)

// Delivery sends everything that is written, from every instance that runs it.
type Delivery struct {
	Pool      *pgxpool.Pool
	Publisher Publisher
	Logger    *slog.Logger
	Bell      *Bell
}

func (delivery Delivery) Run(ctx context.Context) error {
	var waitGroup sync.WaitGroup
	for shard := range Shards {
		waitGroup.Go(func() { delivery.relay(ctx, shard) })
	}
	delivery.sweep(ctx)
	waitGroup.Wait()
	return nil
}

// relay sends the messages of one shard in the order they were written. It
// stops at a message that cannot be sent, because skipping it would let an
// older state overwrite a newer one.
func (delivery Delivery) relay(ctx context.Context, shard int) {
	failures, taken := 0, 0
	for ctx.Err() == nil {
		isMine, sent, err := delivery.sendBatch(ctx, shard)
		switch {
		case err != nil:
			if ctx.Err() == nil {
				delivery.Logger.Warn("outbox messages are waiting", "shard", shard, "error", err)
			}
			afterFailure.Wait(ctx, failures)
			failures++
		case !isMine:
			// The other instance may have looked before our message was there.
			whileTaken.Wait(ctx, taken)
			taken++
		case sent == batchSize:
			failures, taken = 0, 0
		default:
			failures, taken = 0, 0
			select {
			case <-ctx.Done():
			case <-delivery.Bell.shards[shard]:
			}
		}
	}
}

// sweep rings for messages that were forgotten, with one question for all shards.
func (delivery Delivery) sweep(ctx context.Context) {
	for resilience.Sleep(ctx, sweepEvery) {
		waiting, err := delivery.findWaiting(ctx)
		if err != nil && ctx.Err() == nil {
			delivery.Logger.Warn("cannot look for forgotten outbox messages", "error", err)
		}
		for _, shard := range waiting {
			if shard >= 0 && shard < Shards {
				delivery.Bell.ring(shard)
			}
		}
	}
}

func (delivery Delivery) findWaiting(ctx context.Context) ([]int, error) {
	ctx, cancel := context.WithTimeout(ctx, sweepLimit)
	defer cancel()
	rows, err := delivery.Pool.Query(ctx, `SELECT DISTINCT shard FROM outbox_messages WHERE published_at IS NULL`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int])
}

func (delivery Delivery) sendBatch(ctx context.Context, shard int) (isMine bool, sent int, err error) {
	ctx, cancel := context.WithTimeout(ctx, sendLimit)
	defer cancel()
	err = pgx.BeginFunc(ctx, delivery.Pool, func(transaction pgx.Tx) error {
		if err := transaction.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock($1, $2)`, lockSpace, shard).Scan(&isMine); err != nil || !isMine {
			return err
		}
		rows, err := transaction.Query(ctx,
			`SELECT id, topic, message_key, payload FROM outbox_messages WHERE shard = $1 AND published_at IS NULL ORDER BY id LIMIT $2`, shard, batchSize)
		if err != nil {
			return err
		}
		messages, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Message])
		if err != nil || len(messages) == 0 {
			return err
		}
		if err := delivery.Publisher.Publish(ctx, messages); err != nil {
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
	return isMine, sent, err
}

type Cleaner struct{ Pool *pgxpool.Pool }

func (cleaner Cleaner) DeletePublished(ctx context.Context, before time.Time) (int64, error) {
	result, err := cleaner.Pool.Exec(ctx, `DELETE FROM outbox_messages WHERE published_at < $1`, before)
	return result.RowsAffected(), err
}
