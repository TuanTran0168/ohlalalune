-- +goose Up
-- One reading of the pulse for everybody who counts: no question has to take the
-- document apart again.
ALTER TABLE show_moments
    ADD COLUMN performance_id uuid,
    ADD COLUMN audience integer GENERATED ALWAYS AS (coalesce((pulse ->> 'audienceCount')::integer, 0)) STORED,
    ADD COLUMN applause double precision GENERATED ALWAYS AS (coalesce((pulse #>> '{gestures,clap,rate}')::double precision, 0)) STORED,
    ADD COLUMN flowers integer GENERATED ALWAYS AS (coalesce((pulse #>> '{gestures,toss_flower,burst}')::integer, 0)) STORED;

-- How many messages were written, never what they said.
CREATE TABLE show_messages (
    show_id  uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    at       timestamptz NOT NULL,
    messages integer NOT NULL,
    PRIMARY KEY (show_id, at)
);

-- What the house is asked about most, added up while it happens. The nil
-- identifier stands for the time between the songs.
CREATE TABLE show_hours (
    show_id          uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    hour             timestamptz NOT NULL,
    performance_id   uuid NOT NULL,
    audience_seconds bigint NOT NULL DEFAULT 0,
    largest_audience integer NOT NULL DEFAULT 0,
    applause_seconds double precision NOT NULL DEFAULT 0,
    flowers          integer NOT NULL DEFAULT 0,
    messages         integer NOT NULL DEFAULT 0,
    PRIMARY KEY (show_id, hour, performance_id)
);
CREATE INDEX show_hours_hour ON show_hours (hour);

-- A music room changes its songs, and the names of the old ones are still asked
-- for. Whoever saves a show writes it; this fills it for those that are there.
CREATE TABLE performed_songs (
    show_id        uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    performance_id uuid NOT NULL,
    song_key       text NOT NULL,
    title          text NOT NULL,
    artist         text NOT NULL,
    PRIMARY KEY (show_id, performance_id)
);
INSERT INTO performed_songs (show_id, performance_id, song_key, title, artist)
SELECT shows.id, entry.key::uuid, CASE entry.value -> 'source' ->> 'kind'
        WHEN 'youtube' THEN concat_ws(':', 'youtube', entry.value -> 'source' ->> 'videoId', entry.value -> 'source' ->> 'startMilliseconds')
        WHEN 'synthesized' THEN concat_ws(':', 'synthesized', entry.value -> 'source' ->> 'arrangementKey')
        ELSE concat_ws(':', entry.value -> 'source' ->> 'kind', entry.value -> 'source' ->> 'url') END,
    entry.value ->> 'title', coalesce(entry.value ->> 'artist', '')
FROM shows, jsonb_each(timeline -> 'performances') AS entry;

-- How far the messages of each partition have been counted.
CREATE TABLE count_progress (
    topic       text NOT NULL,
    partition   integer NOT NULL,
    next_offset bigint NOT NULL,
    newest_at   timestamptz NOT NULL,
    PRIMARY KEY (topic, partition)
);

CREATE INDEX shows_evenings ON shows (starts_at) WHERE mode = 'once';
CREATE INDEX ticket_orders_created ON ticket_orders (created_at) WHERE status = 'issued';

-- +goose Down
DROP INDEX ticket_orders_created, shows_evenings;
DROP TABLE count_progress, performed_songs, show_hours, show_messages;
ALTER TABLE show_moments DROP COLUMN flowers, DROP COLUMN applause, DROP COLUMN audience, DROP COLUMN performance_id;
