package httpapi

import "github.com/prometheus/client_golang/prometheus"

type Metrics struct{ Requests *prometheus.HistogramVec }

func NewMetrics(registry prometheus.Registerer) Metrics {
	metrics := Metrics{Requests: prometheus.NewHistogramVec(prometheus.HistogramOpts{
		Name: "director_http_request_seconds", Help: "Time to answer a request, by route and status class.",
		Buckets: prometheus.ExponentialBuckets(0.001, 2.5, 9),
	}, []string{"method", "route", "status"})}
	registry.MustRegister(metrics.Requests)
	return metrics
}
