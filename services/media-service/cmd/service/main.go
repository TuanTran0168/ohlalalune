package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/TuanTran0168/ohlalalune/services/media-service/internal/bootstrap"
	"github.com/TuanTran0168/ohlalalune/shared/go/logging"
)

func main() {
	if err := run(); err != nil {
		slog.Error("the workshop stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	configuration, err := bootstrap.ReadConfiguration()
	if err != nil {
		return err
	}
	logger := logging.New(os.Stdout, "media-service", configuration.InstanceID, configuration.LogLevel)
	return bootstrap.RunService(ctx, configuration, logger)
}
