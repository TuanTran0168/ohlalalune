// Command migrate prepares PostgreSQL and Kafka for this version.
package main

import (
	"context"
	"log/slog"
	"os"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/bootstrap"
)

const timeout = 2 * time.Minute

func main() {
	if err := prepare(); err != nil {
		slog.Error("the storage could not be prepared", "error", err)
		os.Exit(1)
	}
	slog.Info("the storage is ready")
}

func prepare() error {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	configuration, err := bootstrap.ReadStorageConfiguration()
	if err != nil {
		return err
	}
	return bootstrap.Prepare(ctx, configuration)
}
