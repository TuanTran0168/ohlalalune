// Package bootstrap reads the configuration and puts the workshop together.
package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/collectors"
	"github.com/prometheus/client_golang/prometheus/promhttp"

	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/adapters/ffmpeg"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/adapters/kafka"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/adapters/storage"
	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/configuration"
	"github.com/TuanTran0168/ohlalalune/shared/go/lifecycle"
	"github.com/TuanTran0168/ohlalalune/shared/go/objectstore"
	"github.com/TuanTran0168/ohlalalune/shared/go/operations"
)

const shutdownTimeout = 15 * time.Second

type Configuration struct {
	InstanceID        string
	LogLevel          string
	OperationsAddress string
	KafkaBrokers      []string
	KafkaReplication  int
	ObjectStore       objectstore.Settings
	OriginalsBucket   string
	PublishedBucket   string
	WorkDirectory     string
}

func ReadConfiguration() (Configuration, error) {
	reader := configuration.NewReader(os.Getenv)
	hostname, _ := os.Hostname()
	loaded := Configuration{
		InstanceID:        reader.Text("INSTANCE_ID", hostname),
		LogLevel:          reader.Text("LOG_LEVEL", "info"),
		OperationsAddress: reader.Text("OPERATIONS_ADDRESS", ":9090"),
		KafkaBrokers:      reader.List("KAFKA_BROKERS"),
		KafkaReplication:  reader.Integer("KAFKA_REPLICATION_FACTOR", 1),
		ObjectStore:       objectstore.ReadSettings(reader),
		OriginalsBucket:   reader.Required("ORIGINALS_BUCKET"),
		PublishedBucket:   reader.Required("PUBLISHED_BUCKET"),
		WorkDirectory:     reader.Text("WORK_DIRECTORY", os.TempDir()),
	}
	if len(loaded.KafkaBrokers) == 0 {
		reader.Reject(errors.New("KAFKA_BROKERS is required"))
	}
	return loaded, reader.Err()
}

func RunService(ctx context.Context, settings Configuration, logger *slog.Logger) error {
	registry := prometheus.NewRegistry()
	registry.MustRegister(collectors.NewGoCollector(), collectors.NewProcessCollector(collectors.ProcessCollectorOpts{}))
	workshop := storage.Workshop{Directory: settings.WorkDirectory}
	if err := workshop.Clear(); err != nil {
		return err
	}
	prepare := application.Prepare{
		Originals: storage.Originals{Store: objectstore.New(settings.ObjectStore, settings.OriginalsBucket)},
		Stage:     storage.Stage{Store: objectstore.New(settings.ObjectStore, settings.PublishedBucket)},
		Tools:     ffmpeg.Tools{}, Workshop: workshop,
	}
	jobs, err := kafka.NewJobConsumer(settings.KafkaBrokers, kafka.JobGroup, prepare, kafka.NewMetrics(registry), logger)
	if err != nil {
		return err
	}
	handler := operations.Handler(promhttp.HandlerFor(registry, promhttp.HandlerOpts{ErrorHandling: promhttp.ContinueOnError}),
		map[string]operations.Check{"kafka": jobs.Client.Ping})
	logger.Info("the workshop is ready")
	return lifecycle.Run(ctx, logger, shutdownTimeout,
		lifecycle.Task{Name: "jobs", Run: jobs.Run},
		lifecycle.Task{Name: "operations", Run: operations.Serve(operations.NewServer(settings.OperationsAddress, handler))},
	)
}

// Prepare creates the buckets and the topics before a new version starts. It
// may run several times and on several instances.
func Prepare(ctx context.Context, settings Configuration) error {
	for _, bucket := range []string{settings.OriginalsBucket, settings.PublishedBucket} {
		if err := objectstore.New(settings.ObjectStore, bucket).EnsureBucket(ctx); err != nil {
			return fmt.Errorf("bucket %s: %w", bucket, err)
		}
	}
	client, err := kafka.NewClient(settings.KafkaBrokers)
	if err != nil {
		return err
	}
	defer client.Close()
	return kafka.EnsureTopics(ctx, client, settings.KafkaReplication)
}
