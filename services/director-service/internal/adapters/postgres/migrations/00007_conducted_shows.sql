-- +goose Up
-- Evenings that are over wait two days for nothing but their removal, and are
-- looked for in every round.
CREATE INDEX shows_to_retire ON shows (id) WHERE retired_at IS NULL AND status <> 'scheduled';
DROP INDEX shows_conducted;

-- +goose Down
CREATE INDEX shows_conducted ON shows (starts_at) WHERE retired_at IS NULL AND mode = 'once';
DROP INDEX shows_to_retire;
