-- +goose Up

-- While songs of guests are in the running order of a music room, house_timeline
-- keeps the round that the room returns to. The switches are here and not in
-- rooms, because a room that was opened from a file has no row there.
ALTER TABLE shows
    ADD COLUMN house_timeline jsonb,
    ADD COLUMN takes_guest_songs boolean NOT NULL DEFAULT true,
    ADD COLUMN takes_links  boolean NOT NULL DEFAULT true;

-- The revision of the show also grows with every song of a guest. The staff must
-- only be stopped when somebody else changed the same list of songs.
ALTER TABLE rooms ADD COLUMN revision bigint NOT NULL DEFAULT 1;

-- Who asked. What they asked for is in the timeline.
CREATE TABLE guest_songs (
    request_id   uuid PRIMARY KEY,
    show_id      uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    guest_id     uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    requested_at timestamptz NOT NULL
);
CREATE INDEX guest_songs_of_a_guest ON guest_songs (show_id, guest_id);
CREATE INDEX guest_songs_by_guest ON guest_songs (guest_id);
CREATE INDEX guest_songs_by_age ON guest_songs (requested_at);

-- +goose Down

DROP TABLE guest_songs;
ALTER TABLE rooms DROP COLUMN revision;
ALTER TABLE shows DROP COLUMN house_timeline, DROP COLUMN takes_guest_songs, DROP COLUMN takes_links;
