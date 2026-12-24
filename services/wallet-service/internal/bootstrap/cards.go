package bootstrap

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/prometheus/client_golang/prometheus"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/adapters/kafka"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/adapters/postgres"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/adapters/stripe"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/payment"
	"github.com/TuanTran0168/ohlalalune/shared/go/lifecycle"
	"github.com/TuanTran0168/ohlalalune/shared/go/operations"
	"github.com/TuanTran0168/ohlalalune/shared/go/resilience"
)

var gatewayBackoff = resilience.Backoff{First: 2 * time.Second, Longest: 5 * time.Minute}

// cardTasks is everything that only runs with a gateway behind it.
func cardTasks(settings Configuration, pool *pgxpool.Pool, registry prometheus.Registerer, logger *slog.Logger) ([]lifecycle.Task, error) {
	gateway, err := stripe.NewGateway(settings.Stripe)
	if err != nil {
		return nil, err
	}
	work, payments := postgres.PaymentWork{Pool: pool}, postgres.Payments{Pool: pool}
	commands, err := kafka.NewPaymentConsumer(settings.KafkaBrokers, kafka.PaymentGroup,
		application.TakePaymentCommand{Work: work, Now: time.Now, Logger: logger}, logger)
	if err != nil {
		return nil, err
	}

	errands := prometheus.NewCounterVec(prometheus.CounterOpts{Name: "payment_errands_total", Help: "Visits to the payment gateway by errand and outcome."}, []string{"errand", "outcome"})
	differences := prometheus.NewGauge(prometheus.GaugeOpts{Name: "payment_differences", Help: "Payments of the last two days that the gateway sees differently."})
	registry.MustRegister(errands, differences)

	clerk := application.Clerk{
		Work: work, Board: payments, Gateway: gateway, Now: time.Now, Logger: logger, Patience: gatewayBackoff.Delay,
		Observer: func(errand payment.Errand, err error) {
			outcome := "done"
			if err != nil {
				outcome = "failed"
			}
			errands.WithLabelValues(string(errand), outcome).Inc()
		},
	}
	reconciler := newReconciler(gateway, payments, logger)
	reconciler.Observer = func(result application.Reconciliation) { differences.Set(float64(len(result.Differences))) }
	tasks := []lifecycle.Task{
		{Name: "payment commands", Run: commands.Run},
		{Name: "payment clerk", Run: clerk.Run},
		{Name: "payment reconciler", Run: reconciler.Run},
	}
	if settings.Stripe.WebhookSecret == "" {
		logger.Info("no payment notifications: STRIPE_WEBHOOK_SECRET is not set, so open payments are asked about instead")
		return tasks, nil
	}
	mux := http.NewServeMux()
	mux.Handle("POST "+stripe.NotificationPath, stripe.Notifications{Secret: settings.Stripe.WebhookSecret, Board: payments, Now: time.Now, Logger: logger})
	return append(tasks, lifecycle.Task{Name: "payment notifications", Run: operations.Serve(operations.NewServer(settings.HTTPAddress, mux))}), nil
}

func newReconciler(gateway application.Gateway, payments postgres.Payments, logger *slog.Logger) application.Reconciler {
	return application.Reconciler{Gateway: gateway, Books: payments, Notices: payments, Now: time.Now, Logger: logger}
}

// AuditPayments compares the payments of the last two days with the gateway.
func AuditPayments(ctx context.Context, settings Configuration, logger *slog.Logger) (result application.Reconciliation, err error) {
	gateway, err := stripe.NewGateway(settings.Stripe)
	if err != nil {
		return result, err
	}
	err = WithDatabase(ctx, settings, func(pool *pgxpool.Pool) error {
		result, err = newReconciler(gateway, postgres.Payments{Pool: pool}, logger).Compare(ctx, time.Now().Add(-application.ReconcileWindow))
		return err
	})
	return result, err
}
