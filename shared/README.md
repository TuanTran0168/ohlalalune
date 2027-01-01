# Shared

Technical code that more than one service needs. It holds no business rules: nothing here
knows what a show, a seat or a song is. Something used by one service only stays in that service.

| Go package | What it does |
|---|---|
| [`outbox`](go/outbox) | Saves a message in the same transaction as the change it announces, and sends it afterwards |
| [`broker`](go/broker) | Connects to Kafka |
| [`database`](go/database) | Opens PostgreSQL so that no statement can run, or wait, forever |
| [`objectstore`](go/objectstore) | Keeps files in any store that speaks S3 |
| [`resilience`](go/resilience) | Keeps one failing part from becoming everybody's problem |
| [`lifecycle`](go/lifecycle) | Starts the parts of a program together, and stops them together |
| [`operations`](go/operations) | Health, readiness and metrics, on a port the public never reaches |
| [`housekeeping`](go/housekeeping/README.md) | Removes old rows, records and files, as a YAML file says. New ways of cleaning are plugins |
| [`configuration`](go/configuration), [`logging`](go/logging) | Settings from the environment, and JSON logs |

| Rust module | What it does |
|---|---|
| [`circuit_breaker`](rust/src/circuit_breaker.rs), [`retry`](rust/src/retry.rs) | Stop asking a broken part, and ask again later |
| [`shutdown`](rust/src/shutdown.rs) | Stops a program in order |
| [`configuration`](rust/src/configuration.rs), [`logging`](rust/src/logging.rs) | Settings from the environment, and JSON logs |
