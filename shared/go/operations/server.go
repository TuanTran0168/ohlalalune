// Package operations serves the health, readiness and metrics addresses that
// an operator needs, on a port the public never reaches.
package operations

import (
	"context"
	"errors"
	"net"
	"net/http"
	"time"
)

const (
	checkTimeout      = 2 * time.Second
	readHeaderTimeout = 5 * time.Second
	shutdownTimeout   = 10 * time.Second
)

type Check func(ctx context.Context) error

// Handler answers /livez always, and /readyz only while every check passes.
func Handler(metrics http.Handler, checks map[string]Check) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /metrics", metrics)
	mux.HandleFunc("GET /livez", func(response http.ResponseWriter, _ *http.Request) { _, _ = response.Write([]byte("ok")) })
	mux.HandleFunc("GET /readyz", func(response http.ResponseWriter, request *http.Request) {
		ctx, cancel := context.WithTimeout(request.Context(), checkTimeout)
		defer cancel()
		for name, check := range checks {
			if err := check(ctx); err != nil {
				http.Error(response, name+" is not ready", http.StatusServiceUnavailable)
				return
			}
		}
		_, _ = response.Write([]byte("ready"))
	})
	return mux
}

func NewServer(address string, handler http.Handler) *http.Server {
	return &http.Server{Addr: address, Handler: handler, ReadHeaderTimeout: readHeaderTimeout}
}

// Serve runs a server until the context ends, then lets open requests finish.
func Serve(server *http.Server) func(ctx context.Context) error {
	return func(ctx context.Context) error {
		listener, err := net.Listen("tcp", server.Addr)
		if err != nil {
			return err
		}
		failed := make(chan error, 1)
		go func() { failed <- server.Serve(listener) }()
		select {
		case err := <-failed:
			return err
		case <-ctx.Done():
			shutdownContext, cancel := context.WithTimeout(context.WithoutCancel(ctx), shutdownTimeout)
			defer cancel()
			if err := server.Shutdown(shutdownContext); !errors.Is(err, http.ErrServerClosed) {
				return err
			}
			return nil
		}
	}
}
