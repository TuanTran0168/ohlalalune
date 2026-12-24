# Media

Turns whatever the staff uploads into something every browser can play. Written in Go
around ffmpeg. It keeps nothing itself: files are in the object store, and the Director
remembers what they are.

## From upload to stage

The file never passes through the Director, and converting it never slows down a show.

```mermaid
sequenceDiagram
  participant B as Browser
  participant D as Director
  participant S as Object store
  participant M as Media
  B->>D: may I upload 300 MB?
  D-->>B: signed addresses for the parts that are missing
  B->>S: three parts at a time. After a lost connection only what is missing
  B->>D: done
  D->>S: is everything there? put it together
  D->>M: prepare it, through Kafka
  M->>S: read the original, write what will be played
  M->>D: ready, 3 minutes 42, through Kafka
```

## What it makes

- **Video** of at most 1280 × 720 and 30 frames a second, with a key frame every two seconds, so jumping is quick.
- **Sound** as AAC, 160 kbit/s, every recording equally loud (−16 LUFS).
- **A voice track:** how strong the voice is over time. The drawn singer moves the lips to it.

A recording lasts between 10 seconds and 20 minutes. The original is deleted once the
playable version is there.

## Files from strangers

Only containers that hold everything themselves are opened, and ffmpeg may read local files
only, so a file cannot make it fetch anything. The container runs without privileges, with
limited memory, and a job has 30 minutes.

## If it fails

New recordings wait in Kafka, and no show notices. A broken file is reported to the staff,
who can try again. Why the files are not in a database:
[recordings design](../../agent-system/plans/architecture/recordings-design.md).

## Find your way

| Folder | What is there |
|---|---|
| `internal/domain/recording` | What may be uploaded, and what is made of it |
| `internal/application` | One use case: prepare a recording |
| `internal/adapters` | `ffmpeg`, `kafka`, `storage` |
| `cmd` | `service`, and `prepare` for buckets and topics |

`KAFKA_BROKERS`, the `OBJECT_STORE_…` settings, `ORIGINALS_BUCKET` and `PUBLISHED_BUCKET`
are in the [compose file](docker-compose-local.yaml); the rest is in
[`service.go`](internal/bootstrap/service.go). Port 9090 has `/readyz` and `/metrics`.

```sh
go test ./...      # needs ffmpeg for the tests that convert
```
