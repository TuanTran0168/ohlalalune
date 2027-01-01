-- +goose Up
-- The conductors ask every second which shows have been over for long enough. The
-- answer used to come from the whole history of all shows.
ALTER TABLE shows ADD COLUMN ended_at timestamptz;
UPDATE shows SET ended_at = coalesce(
    (SELECT max(created_at) FROM show_events WHERE show_events.show_id = shows.id), created_at)
WHERE status <> 'scheduled';
ALTER TABLE shows ADD CONSTRAINT shows_ended_at_check CHECK ((status = 'scheduled') = (ended_at IS NULL));

DROP INDEX shows_to_retire;
CREATE INDEX shows_to_retire ON shows (ended_at) WHERE retired_at IS NULL;

-- +goose Down
DROP INDEX shows_to_retire;
CREATE INDEX shows_to_retire ON shows (id) WHERE retired_at IS NULL AND status <> 'scheduled';
ALTER TABLE shows DROP COLUMN ended_at;
