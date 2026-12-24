-- +goose Up
-- What the staff chose for a room that is open around the clock. The timeline
-- of the show has the order that was made from it.
CREATE TABLE rooms (
    show_id uuid PRIMARY KEY REFERENCES shows ON DELETE CASCADE,
    seed    bigint NOT NULL,
    draft   jsonb NOT NULL
);

-- Tells how long a table of such a room has been empty.
ALTER TABLE show_tables ADD COLUMN changed_at timestamptz NOT NULL DEFAULT now();

-- +goose Down
ALTER TABLE show_tables DROP COLUMN changed_at;
DROP TABLE rooms;
