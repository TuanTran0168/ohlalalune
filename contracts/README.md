# Contracts

Everything that crosses a process boundary is defined here first. The JSON
Schemas are the source of truth; the packages are held to them by tests.

| Boundary | Definition | Go | Rust | TypeScript |
|---|---|---|---|---|
| Kafka | `schemas/kafka` | hand-written, fixture-tested | hand-written, fixture-tested | not used |
| Kafka, points wallet | `schemas/kafka/wallet-*` | hand-written, fixture-tested | not used | not used |
| Kafka, recordings | `schemas/kafka/media-*` | hand-written, fixture-tested | not used | not used |
| WebSocket | `schemas/websocket` | what simulated guests need, fixture-tested | hand-written, fixture-tested | generated |
| Redis pulse | `schemas/pulse` | not used | hand-written, fixture-tested | not used |
| HTTP | `openapi.yaml` | hand-written | not used | hand-written |
| Gestures, sceneries, genres, singers, looks of the stage, themes, places that have music | `gestures.json`, `sceneries.json`, `genres.json`, `singers.json`, `stage-looks.json`, `themes.json`, `music-providers.json` | | compiled in | imported |

## Rules

1. Change the contract before the code, in the same pull request.
2. Within a version, only optional fields may be added.
3. An incompatible change is a new version. Both are written until nobody reads the old one.
4. Writers are strict, readers ignore fields they do not know.
5. A published fixture is never edited. `fixtures/timeline` holds the cases that
   keep the Go and Rust timeline resolvers identical.

Times are integers: milliseconds since the Unix epoch, in fields ending with `AtMilliseconds`.
