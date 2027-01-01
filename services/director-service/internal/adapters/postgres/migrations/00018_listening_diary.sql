-- +goose Up
-- One row for each song a guest knows, however often they hear it. Somebody who
-- listens all day would otherwise fill a hundred thousand rows in a year.
CREATE TABLE heard_songs (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id   uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    song_key   text NOT NULL,
    title      text NOT NULL,
    artist     text NOT NULL,
    show_title text NOT NULL,
    heard_at   timestamptz NOT NULL,
    times      integer NOT NULL DEFAULT 1 CHECK (times > 0),
    UNIQUE (guest_id, song_key)
) WITH (fillfactor = 80);
-- There is no index by heard_at on purpose: it changes with every song, and only
-- the housekeeping looks for it, once an hour.

ALTER TABLE guests ADD COLUMN keeps_diary boolean NOT NULL DEFAULT true;

-- +goose Down
ALTER TABLE guests DROP COLUMN keeps_diary;
DROP TABLE heard_songs;
