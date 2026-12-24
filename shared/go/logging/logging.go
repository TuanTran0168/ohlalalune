// Package logging sets up the JSON logs every Go process writes.
package logging

import (
	"io"
	"log/slog"
)

func New(output io.Writer, service, instanceID, level string) *slog.Logger {
	var parsed slog.Level
	if err := parsed.UnmarshalText([]byte(level)); err != nil {
		parsed = slog.LevelInfo
	}
	handler := slog.NewJSONHandler(output, &slog.HandlerOptions{Level: parsed})
	return slog.New(handler).With("service", service, "instanceId", instanceID)
}
