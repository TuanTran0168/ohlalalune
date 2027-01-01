-- +goose Up

-- Every event remembers the whole timeline it led to. That helps to find out what
-- went wrong lately; later the copy is removed and the event itself stays.
ALTER TABLE show_events ALTER COLUMN timeline DROP NOT NULL;

-- +goose Down
UPDATE show_events SET timeline = '{}' WHERE timeline IS NULL;
ALTER TABLE show_events ALTER COLUMN timeline SET NOT NULL;
