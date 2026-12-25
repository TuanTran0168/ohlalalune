// Package bootstrap reads the configuration and puts the wallet together.
package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/collectors"
	"github.com/prometheus/client_golang/prometheus/promhttp"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/adapters/kafka"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/adapters/postgres"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/adapters/stripe"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
	"github.com/TuanTran0168/ohlalalune/shared/go/configuration"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/lifecycle"
	"github.com/TuanTran0168/ohlalalune/shared/go/operations"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

const (
	applicationName            = "wallet-service"
	defaultDatabaseConnections = 24
	toolConnections            = 2
	shutdownTimeout            = 15 * time.Second
	tidyEvery                  = time.Hour
	outboxKeptFor              = 24 * time.Hour
)

type Configuration struct {
	InstanceID          string
	LogLevel            string
	OperationsAddress   string
	DatabaseURL         string
	DatabaseConnections int
	KafkaBrokers        []string
	KafkaReplication    int
	HTTPAddress         string
	Stripe              stripe.Settings
}

func ReadConfiguration() (Configuration, error) {
	reader := configuration.NewReader(os.Getenv)
	hostname, _ := os.Hostname()
	loaded := Configuration{
		InstanceID:          reader.Text("INSTANCE_ID", hostname),
		LogLevel:            reader.Text("LOG_LEVEL", "info"),
		OperationsAddress:   reader.Text("OPERATIONS_ADDRESS", ":9090"),
		DatabaseURL:         reader.Required("DATABASE_URL"),
		DatabaseConnections: reader.Integer("DATABASE_CONNECTIONS", defaultDatabaseConnections),
		KafkaBrokers:        reader.List("KAFKA_BROKERS"),
		KafkaReplication:    reader.Integer("KAFKA_REPLICATION_FACTOR", 1),
		HTTPAddress:         reader.Text("HTTP_ADDRESS", ":8080"),
		Stripe: stripe.Settings{
			APIURL:        reader.Text("STRIPE_API_URL", "https://api.stripe.com"),
			SecretKey:     reader.Text("STRIPE_SECRET_KEY", ""),
			WebhookSecret: reader.Text("STRIPE_WEBHOOK_SECRET", ""),
			Origin:        reader.Text("PUBLIC_ORIGIN", ""),
		},
	}
	if len(loaded.KafkaBrokers) == 0 {
		reader.Reject(errors.New("KAFKA_BROKERS is required"))
	}
	if loaded.Stripe.SecretKey != "" && loaded.Stripe.Origin == "" {
		reader.Reject(errors.New("PUBLIC_ORIGIN is required with STRIPE_SECRET_KEY: payers must find their way back"))
	}
	return loaded, reader.Err()
}

func RunService(ctx context.Context, settings Configuration, logger *slog.Logger) error {
	pool, err := database.Connect(ctx, settings.DatabaseURL, applicationName, settings.DatabaseConnections)
	if err != nil {
		return err
	}
	defer pool.Close()
	producer, err := kafka.NewClient(settings.KafkaBrokers)
	if err != nil {
		return err
	}
	defer producer.Close()
	registry := prometheus.NewRegistry()
	registry.MustRegister(collectors.NewGoCollector(), collectors.NewProcessCollector(collectors.ProcessCollectorOpts{}))
	execute := application.ExecuteCommand{Work: postgres.UnitOfWork{Pool: pool}, Now: time.Now}
	commands, err := kafka.NewCommandConsumer(settings.KafkaBrokers, kafka.CommandGroup, execute, kafka.NewCommandCounter(registry), logger)
	if err != nil {
		return err
	}

	tasks := []lifecycle.Task{
		{Name: "commands", Run: commands.Run},
		{Name: "tidy", Run: tidy(outbox.Cleaner{Pool: pool}, logger)},
	}
	if settings.Stripe.SecretKey == "" {
		// Nobody reads the commands then: they wait until there is a key.
		logger.Info("card payments are off: STRIPE_SECRET_KEY is not set")
	} else {
		cards, err := cardTasks(settings, pool, registry, logger)
		if err != nil {
			return err
		}
		tasks = append(tasks, cards...)
	}
	for shard := range outbox.Shards {
		relay := outbox.Relay{Pool: pool, Publisher: broker.Publisher{Client: producer}, Logger: logger, Shard: shard}
		tasks = append(tasks, lifecycle.Task{Name: fmt.Sprintf("outbox relay %d", shard), Run: relay.Run})
	}
	handler := operations.Handler(promhttp.HandlerFor(registry, promhttp.HandlerOpts{ErrorHandling: promhttp.ContinueOnError}),
		map[string]operations.Check{"database": pool.Ping})
	tasks = append(tasks, lifecycle.Task{Name: "operations", Run: operations.Serve(operations.NewServer(settings.OperationsAddress, handler))})
	logger.Info("the wallet is ready")
	return lifecycle.Run(ctx, logger, shutdownTimeout, tasks...)
}

func tidy(cleaner outbox.Cleaner, logger *slog.Logger) func(context.Context) error {
	return func(ctx context.Context) error {
		ticker := time.NewTicker(tidyEvery)
		defer ticker.Stop()
		for {
			if _, err := cleaner.DeletePublished(ctx, time.Now().Add(-outboxKeptFor)); err != nil && ctx.Err() == nil {
				logger.Warn("old messages were not removed", "error", err)
			}
			select {
			case <-ctx.Done():
				return nil
			case <-ticker.C:
			}
		}
	}
}

// Prepare brings the database and the topics up to date before a new version
// starts. It may run several times and on several instances.
func Prepare(ctx context.Context, settings Configuration) error {
	return WithDatabase(ctx, settings, func(pool *pgxpool.Pool) error {
		if err := postgres.Migrate(ctx, pool); err != nil {
			return fmt.Errorf("migrations: %w", err)
		}
		client, err := kafka.NewClient(settings.KafkaBrokers)
		if err != nil {
			return err
		}
		defer client.Close()
		return kafka.EnsureTopics(ctx, client, settings.KafkaReplication)
	})
}

func WithDatabase(ctx context.Context, settings Configuration, work func(*pgxpool.Pool) error) error {
	pool, err := database.Connect(ctx, settings.DatabaseURL, applicationName, toolConnections)
	if err != nil {
		return err
	}
	defer pool.Close()
	return work(pool)
}
