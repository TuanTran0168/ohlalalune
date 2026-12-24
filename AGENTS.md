# ohlalalune

A live music lounge for people who are far away. Go (Director, Wallet), Rust (Realtime),
Next.js (Lounge), PostgreSQL, Kafka, Redis, LiveKit.

## Read first

- [Requirements](agent-system/plans/product/product-requirements.md) and
  [system design](agent-system/plans/architecture/system-design.md): what is
  built and why. Change them together with the code.
- [Git convention](agent-system/rules/git-convention.md) and
  [coding style](agent-system/rules/coding-style.md): every commit follows them.

## Rules

- **Contracts first.** Change `contracts/` before the code, in the same pull
  request. Never edit a published fixture.
- **Dependencies point inwards:** domain ← application ← adapters ← bootstrap.
  The linters enforce it; do not work around them.
- **The browser only draws, plays and reports.** Decisions about the show,
  playback corrections and limits belong to the backend.
- **Nothing covers the YouTube player,** at any window size. A browser test
  checks it.
- **What the whole room sees must be the same for everybody:** no
  `Math.random()` in drawing code, use `createRandom` with the show's seed.
- `shared/` holds no business rules.
- Never write tokens or guest names to logs. Never put tokens in URLs.
- No real singers, venues or brands without permission. The singer is fictional.
- `.env.local` holds local defaults only. Real secrets are never committed.

## Before you say it is done

Commands live in `run.sh`; `make <command>` and, on Windows, `.\run <command>`
call it.

`make check`, and what applies: `make test` (Rust or lounge),
`make test-stack` and `make chaos-director` (anything between the services),
`make chaos-box-office` (tickets and points), `make chaos-payments` (cards),
`make load-test` (the hot path), `make measure-room` (drawing or sound).
