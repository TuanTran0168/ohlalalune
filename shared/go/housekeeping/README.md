# Housekeeping

Removes what a service no longer needs. A YAML file says what, when and how; adding a table
takes a few lines there and no code. The package knows nothing about the service it runs in.

```yaml
is_on: true        # false: nothing is removed any more
every: 1h
time_limit: 10m    # of one round

rules:
  - name: Messages that were sent
    uses: postgres.delete_rows
    older_than: 24h
    with: { table: outbox_messages, by: published_at }

  - name: Old drafts
    uses: postgres.delete_rows
    is_on: false
    older_than: 90d
    with: { table: drafts, by: changed_at, where: NOT is_shared }
```

Save the file and the worker follows within a minute. A file with a mistake is refused as a
whole: every mistake is in the log, nothing is removed, and the service goes on. On a server
the file is mounted into the container. An editor that replaces a file instead of changing it
needs a restart to be noticed there.

## Kinds

| `uses` | `with` | What it does |
|---|---|---|
| `postgres.delete_rows` | `table`, `by`, `where` | Deletes rows, 5,000 at a time. `by` is the column with their time. `where` is a condition in SQL; `$1` in it is the moment before which things are old |
| `postgres.clear_columns` | the same and `columns` | Empties columns and keeps the rows |
| `kafka.delete_records` | `topics` | Deletes records, but none that a group of readers has not read. Refuses compacted topics |
| `files.delete` | `folder`, `names` | Deletes files directly in a folder, such as `*.log` |

They need `older_than`, like `12h` or `30d`.

## A kind of your own

```go
chores := housekeeping.Kinds{
	"garage.sell_old_cars": housekeeping.Aged(func(ctx context.Context, before time.Time) (int64, error) {
		return garage.SellOlderThan(ctx, before)
	}),
}
worker := housekeeping.Worker{Path: "housekeeping.yaml", Logger: logger, Kinds: housekeeping.Join(postgres.Kinds(pool), chores)}
```

`Aged` is for work that needs an age and `Plain` for work that does not. A kind with options
reads them with `rule.Options`. Several instances may run the same work at the same moment.
