// Command pretend-stripe speaks the small part of Stripe's API that the wallet
// uses, so that the real adapter runs in every test. No money, no cards and no
// account are involved, and everything is forgotten when it stops.
//
// It behaves as badly as the documentation allows: notifications arrive twice
// and late, a key is answered with the same words again, and tests can make it
// lose notifications or stop answering (see trouble.go).
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

const (
	readHeaderTimeout = 5 * time.Second
	shutdownTimeout   = 3 * time.Second
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	bank := newBank(settings{
		SecretKey:       required("STRIPE_SECRET_KEY"),
		WebhookSecret:   required("STRIPE_WEBHOOK_SECRET"),
		NotificationURL: required("NOTIFICATION_URL"),
		PublicURL:       required("PUBLIC_URL"),
	})
	server := &http.Server{Addr: ":8080", Handler: bank.handler(), ReadHeaderTimeout: readHeaderTimeout}
	go func() {
		<-ctx.Done()
		closing, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
		defer cancel()
		_ = server.Shutdown(closing)
	}()
	log.Print("the pretended gateway is ready")
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func required(name string) string {
	value := os.Getenv(name)
	if value == "" {
		log.Fatalf("%s is required", name)
	}
	return value
}
