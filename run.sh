#!/usr/bin/env bash
# Every command of this repository, for machines with or without make.
#   Linux, macOS, Git Bash:  ./run.sh <command>
#   PowerShell, cmd:         .\run <command>
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

readonly LOUNGE=apps/ohlalalune-lounge
readonly DEFAULT_COMMAND=help
# The first start compiles everything, on a slow machine too.
readonly START_LIMIT_SECONDS=1800
# What hearing music in a room needs.
readonly ESSENTIAL_SERVICES=(postgres redis kafka director-1 realtime-1 lounge proxy)

usage() {
  cat <<'USAGE'
Usage: ./run.sh <command>      (PowerShell: .\run <command>)

Use the lounge, needs Docker:
  start               Start everything
  start-essential     Start only what hearing music needs: no tickets, uploads, voice or letters
  seed                Open the nine music rooms, or bring them up to date with programmes/
  seed-evening        Put an evening with tickets on the calendar, 30 minutes from now
  stop                Stop; data is kept
  status              List what runs
  logs                Follow the logs; Ctrl+C leaves, and everything goes on
  observe             Add Prometheus and Grafana, http://localhost:42030
  realtime-reload     Compile the Rust service again, replace one instance at a time

Development:
  lounge-dev          The lounge with hot reload; start puts the container back
  contracts           Generate TypeScript after changing contracts/schemas
  check               Types, lint and tests that need neither Docker nor a browser
  test                check, the Rust service, and the lounge in a real browser

Against the running stack:
  test-stack          Two guests spend a whole evening
  chaos-director      Break the stack during a show
  chaos-box-office    Break it while a crowd buys tickets, then count every point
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
compose() {
  needs docker
  docker compose --env-file .env.local -f docker-compose-local.yaml "$@"
}

# Returns when the lounge answers, not when the containers exist.
start() {
  echo "Starting. The first time everything is compiled, which takes some minutes."
  compose up --build --detach --remove-orphans --wait --wait-timeout "$START_LIMIT_SECONDS" "$@"
}

start_essential() {
  # After `start` the others would go on running.
  local others
  others=$(compose ps --services | grep --invert-match --line-regexp --fixed-strings "$(printf '%s\n' "${ESSENTIAL_SERVICES[@]}")" || true)
  # shellcheck disable=SC2086 # One word for each service.
  [ -z "$others" ] || compose stop $others
  # Nobody is shown a button for voice or letters when nothing stands behind it.
  LIVEKIT_API_URL="" SMTP_URL="" COMPANY_ROOM_URLS=ws://realtime-1:8081/live start "${ESSENTIAL_SERVICES[@]}"
}

say_where() {
  echo
  echo "Ready: http://localhost:42300          (staff: http://localhost:42300/admin)"
}

stage_manager() {
  compose exec -T director-1 sh -c "go run ./cmd/stage-manager $1"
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
  # The names with `local-` are the old ones.
  start | local-up-detached)
    start
    say_where
    ;;
  start-essential)
    start_essential
    say_where
    ;;
  stop | local-down) compose --profile observability down --remove-orphans ;;
  logs | local-logs) compose logs --follow ;;
  status | local-status) compose ps ;;
  seed) stage_manager "seed-rooms ../../programmes/*-room.yaml" ;;
  seed-evening) stage_manager "import-programme --starts-in 30m ../../programmes/velvet-night.yaml" ;;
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
