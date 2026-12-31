-- +goose Up
CREATE TABLE favourite_songs (
    id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    song_key text NOT NULL,
    title    text NOT NULL,
    artist   text NOT NULL,
    liked_at timestamptz NOT NULL,
    UNIQUE (guest_id, song_key)
);
CREATE INDEX favourite_songs_song ON favourite_songs (song_key);

-- The way back from a song to the shows that still play it. Whoever saves a show
-- writes it; this fills it once for the shows that are there already.
CREATE TABLE show_songs (
    show_id  uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    song_key text NOT NULL,
    PRIMARY KEY (show_id, song_key)
);
CREATE INDEX show_songs_song ON show_songs (song_key);

INSERT INTO show_songs (show_id, song_key)
SELECT DISTINCT id, CASE source ->> 'kind'
        WHEN 'youtube' THEN concat_ws(':', 'youtube', source ->> 'videoId', source ->> 'startMilliseconds')
        WHEN 'synthesized' THEN concat_ws(':', 'synthesized', source ->> 'arrangementKey')
        ELSE concat_ws(':', source ->> 'kind', source ->> 'url') END
FROM (SELECT id, timeline -> 'performances' -> (segment ->> 'performanceId') -> 'source' AS source
      FROM shows, jsonb_array_elements(timeline -> 'segments') AS segment WHERE status = 'scheduled') AS played
WHERE source IS NOT NULL;

ALTER TABLE notices ADD COLUMN subject text NOT NULL DEFAULT '';

-- +goose Down
DELETE FROM notices WHERE kind = 'favourite_song';
DELETE FROM notice_switches WHERE kind = 'favourite_song';
ALTER TABLE notices DROP COLUMN subject;
DROP TABLE show_songs, favourite_songs;
