# --env-file is mandatory: Compose only loads a file named `.env` by itself.
DOCKER_COMPOSE := docker compose --env-file .env.local -f docker-compose-local.yaml
LOUNGE := apps/ohlalalune-lounge
.DEFAULT_GOAL := local-up

.PHONY: local-up local-up-detached local-down local-logs local-status observe realtime-reload \
	lounge-dev contracts check test test-stack chaos-director load-test measure-room

local-up:
	$(DOCKER_COMPOSE) up --build --remove-orphans

local-up-detached:
	$(DOCKER_COMPOSE) up --build --detach --remove-orphans

local-down:
	$(DOCKER_COMPOSE) --profile observability down --remove-orphans

local-logs:
	$(DOCKER_COMPOSE) logs --follow

local-status:
	$(DOCKER_COMPOSE) ps

# Prometheus and Grafana: http://localhost:42030
observe:
	$(DOCKER_COMPOSE) --profile observability up --detach prometheus grafana

# Compiles the Rust service again and replaces the instances one at a time.
realtime-reload:
	$(DOCKER_COMPOSE) run --rm --no-deps realtime-build
	$(DOCKER_COMPOSE) restart --no-deps realtime-1
	$(DOCKER_COMPOSE) restart --no-deps realtime-2

# The lounge with hot reload at http://localhost:42300, against the local stack.
# `make local-up-detached` puts the container back.
lounge-dev: export LOUNGE_UPSTREAM := host.docker.internal:3000
lounge-dev:
	$(DOCKER_COMPOSE) up --detach --no-deps proxy
	npm --prefix $(LOUNGE) run dev

# After changing contracts/schemas.
contracts:
	npm --prefix contracts/typescript run generate

# Everything that needs neither Docker nor a browser.
check:
	cd contracts/go && go vet ./... && go test ./...
	cd shared/go && go vet ./... && go test ./...
	cd services/director-service && go vet ./... && go test ./...
	cd tools/load-test && go vet ./...
	npm --prefix contracts/typescript run check
	npm --prefix contracts/typescript run typecheck
	npm --prefix contracts/typescript test
	npm --prefix $(LOUNGE) run typecheck
	npm --prefix $(LOUNGE) run lint
	npm --prefix $(LOUNGE) run format:check
	npm --prefix $(LOUNGE) test

# `check`, the Rust service, and the lounge in a real browser.
test: check
	cd contracts/rust && cargo test
	cd shared/rust && cargo test
	cd services/realtime-service && cargo test
	npm --prefix $(LOUNGE) run build
	npm --prefix $(LOUNGE) run test:browser

# These four need the running stack.
test-stack:
	npm --prefix $(LOUNGE) run test:stack

chaos-director:
	node tools/chaos/rehearse.mjs

load-test:
	node tools/load-test/measure.mjs

measure-room:
	npm --prefix $(LOUNGE) run measure
