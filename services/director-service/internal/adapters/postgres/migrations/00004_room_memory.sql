-- +goose Up
-- Apart from the timeline, because everybody can read that one.
CREATE TABLE show_encores (
    show_id               uuid PRIMARY KEY REFERENCES shows ON DELETE CASCADE,
    performance_id        uuid NOT NULL,
    staging_mode          text NOT NULL,
    duration_milliseconds bigint NOT NULL CHECK (duration_milliseconds > 0),
    rights_note           text NOT NULL,
    performance           jsonb NOT NULL
);

-- What the whole room did, a few seconds at a time. It names nobody.
CREATE TABLE show_moments (
    show_id uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    at      timestamptz NOT NULL,
    pulse   jsonb NOT NULL,
    PRIMARY KEY (show_id, at)
);

-- +goose Down
DROP TABLE show_moments, show_encores;
