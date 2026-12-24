module github.com/TuanTran0168/ohlalalune/services/director-service

go 1.26.0

replace github.com/TuanTran0168/ohlalalune/contracts/go => ../../contracts/go

replace github.com/TuanTran0168/ohlalalune/shared/go => ../../shared/go

require (
	github.com/TuanTran0168/ohlalalune/contracts/go v0.0.0-00010101000000-000000000000
	github.com/TuanTran0168/ohlalalune/shared/go v0.0.0-00010101000000-000000000000
	github.com/google/uuid v1.6.0
	github.com/jackc/pgx/v5 v5.13.0
	github.com/pressly/goose/v3 v3.30.2
)

require (
	github.com/jackc/pgpassfile v1.0.0 // indirect
	github.com/jackc/pgservicefile v0.0.0-20240606120523-5a60cdf6a761 // indirect
	github.com/jackc/puddle/v2 v2.2.3 // indirect
	github.com/mfridman/interpolate v0.2.0 // indirect
	go.uber.org/multierr v1.11.0 // indirect
	golang.org/x/sync v0.25.0 // indirect
	golang.org/x/text v0.44.0 // indirect
)
