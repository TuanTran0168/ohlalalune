// Package backstage collects the totals of the operations page from PostgreSQL
// and Redis.
package backstage

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/prometheus/client_golang/prometheus"
	client "github.com/redis/go-redis/v9"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/cache"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/postgres"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/redis"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

type Reader struct {
	loader *cache.Loader[application.Backstage]
}

func NewReader(pool *pgxpool.Pool, connection *client.Client, clock application.Clock, instanceID string) Reader {
	return Reader{cache.NewLoader(func(ctx context.Context, _ string) (application.Backstage, error) {
		operations, err := postgres.ReadOperations(ctx, pool)
		if err != nil {
			return application.Backstage{}, err
		}
		now := clock.Now()
		servers, redisErr := redis.ListInstances(ctx, connection, now)
		return application.Backstage{
			MeasuredAt: now, DirectorInstance: instanceID, Shows: operations.Shows,
			OutboxBacklog: operations.OutboxBacklog, OldestUnsentAge: operations.OldestUnsentAge, DatabaseLatency: operations.Latency,
			RealtimeServers: servers, IsRealtimeKnown: redisErr == nil,
		}, nil
	})}
}

func (reader Reader) Read(ctx context.Context) (application.Backstage, error) {
	return reader.loader.Get(ctx, "")
}

var (
	waitingMessages = prometheus.NewDesc("director_outbox_waiting", "Messages not yet stored by Kafka.", nil, nil)
	oldestMessage   = prometheus.NewDesc("director_outbox_oldest_seconds", "Age of the oldest message not yet stored by Kafka.", nil, nil)
)

// Reader is also a Prometheus collector, so both show the same numbers.
func (reader Reader) Describe(descriptions chan<- *prometheus.Desc) {
	descriptions <- waitingMessages
	descriptions <- oldestMessage
}

func (reader Reader) Collect(metrics chan<- prometheus.Metric) {
	totals, err := reader.Read(context.Background())
	if err != nil {
		metrics <- prometheus.NewInvalidMetric(waitingMessages, err)
		return
	}
	metrics <- prometheus.MustNewConstMetric(waitingMessages, prometheus.GaugeValue, float64(totals.OutboxBacklog))
	metrics <- prometheus.MustNewConstMetric(oldestMessage, prometheus.GaugeValue, totals.OldestUnsentAge.Seconds())
}
