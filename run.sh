#!/usr/bin/env bash
# Every command of this repository, for machines with or without make.
#   Linux, macOS, Git Bash:  ./run.sh <command>
#   PowerShell, cmd:         .\run <command>
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

readonly LOUNGE=apps/ohlalalune-lounge
readonly DEFAULT_COMMAND=local-up-detached

usage() {
  cat <<'USAGE'
Usage: ./run.sh [command]      (PowerShell: .\run [command])

The local stack, needs Docker:
  local-up            Start and follow the logs; Ctrl+C stops everything
  local-up-detached   Start in the background (default)
  local-down          Stop; data is kept
  local-logs          Follow the logs
  local-status        List the containers
  observe             Add Prometheus and Grafana, http://localhost:42030
  realtime-reload     Compile the Rust service again, replace one instance at a time

Development:
  lounge-dev          The lounge with hot reload; local-up-detached puts the container back
  contracts           Generate TypeScript after changing contracts/schemas
  check               Types, lint and tests that need neither Docker nor a browser
  test                check, the Rust service, and the lounge in a real browser

Against the running stack:
  test-stack          Two guests spend a whole evening
  chaos-director      Break the stack during a show
  chaos-box-office    Break it while a crowd buys tickets, then count every point
  chaos-payments      The same with cards: lost notifications, a gateway that is down
  load-test           5,000 guests
  measure-room        Frame time, darkness and sound in all sceneries
USAGE
}

fail() {
  echo "run.sh: $1" >&2
  exit 1
}

needs() {
  local program
  for program in "$@"; do
    command -v "$program" >/dev/null || fail "this command needs '$program', which is not installed or not on PATH"
  done
}

# --env-file is mandatory: Compose only loads a file named `.env` by itself.
# The second file is optional and never committed: the keys of a Stripe sandbox.
compose() {
  needs docker
  local environment=(--env-file .env.local)
  [ ! -f .env.stripe ] || environment+=(--env-file .env.stripe)
  docker compose "${environment[@]}" -f docker-compose-local.yaml "$@"
}

in_folder() {
  (cd "$1" && shift && "$@")
}

lounge() {
  npm --prefix "$LOUNGE" "$@"
}

check() {
  needs go npm
  local module
  for module in contracts/go shared/go services/director-service services/wallet-service services/media-service; do
    in_folder "$module" go vet ./...
    in_folder "$module" go test ./...
  done
  in_folder tools/load-test go vet ./...
  in_folder tools/pretend-stripe go vet ./...
  in_folder tools/pretend-push go vet ./...
  npm --prefix contracts/typescript run check
  npm --prefix contracts/typescript run typecheck
  npm --prefix contracts/typescript test
  npx --yes @redocly/cli@2.20.0 lint contracts/openapi.yaml
  lounge run typecheck
  lounge run lint
  lounge run format:check
  lounge test
}

run_tests() {
  # Asked first, not after minutes of other tests.
  needs go npm cargo
  check
  local crate
  for crate in contracts/rust shared/rust services/realtime-service; do
    in_folder "$crate" cargo test
  done
  lounge run build
  lounge run test:browser
}

[ $# -le 1 ] || fail "one command at a time; './run.sh help' lists them"

case "${1:-$DEFAULT_COMMAND}" in
  local-up) compose up --build --remove-orphans ;;
  local-up-detached)
    compose up --build --detach --remove-orphans
    echo "The lounge is at http://localhost:42300. The first start compiles for a few minutes."
    ;;
  local-down) compose --profile observability down --remove-orphans ;;
  local-logs) compose logs --follow ;;
  local-status) compose ps ;;
  observe) compose --profile observability up --detach prometheus grafana ;;
  realtime-reload)
    compose run --rm --no-deps realtime-build
    compose restart --no-deps realtime-1
    compose restart --no-deps realtime-2
    ;;
  lounge-dev)
    needs docker npm
    LOUNGE_UPSTREAM=host.docker.internal:3000 compose up --detach --no-deps proxy
    lounge run dev
    ;;
  contracts)
    needs npm
    npm --prefix contracts/typescript run generate
    ;;
  check) check ;;
  test) run_tests ;;
  test-stack)
    needs npm
    lounge run test:stack
    ;;
  chaos-director)
    needs node
    node tools/chaos/rehearse.mjs
    ;;
  chaos-box-office)
    needs node docker
    node tools/chaos/box-office.mjs
    ;;
  chaos-payments)
    needs node docker
    node tools/chaos/card-payments.mjs
    ;;
  load-test)
    needs node
    shift
    node tools/load-test/measure.mjs "$@"
    ;;
  measure-room)
    needs npm
    lounge run measure
    ;;
  help | -h | --help) usage ;;
  *)
    usage >&2
    fail "unknown command '$1'"
    ;;
esac
