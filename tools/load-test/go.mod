module github.com/TuanTran0168/ohlalalune/tools/load-test

go 1.26.0

replace github.com/TuanTran0168/ohlalalune/contracts/go => ../../contracts/go

require (
	github.com/TuanTran0168/ohlalalune/contracts/go v0.0.0-00010101000000-000000000000
	github.com/coder/websocket v1.8.17
	github.com/golang-jwt/jwt/v5 v5.3.1
	github.com/google/uuid v1.6.0
)
