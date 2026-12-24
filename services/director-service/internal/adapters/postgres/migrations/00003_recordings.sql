-- +goose Up
CREATE TABLE recordings (
    id              uuid PRIMARY KEY,
    title           text NOT NULL,
    artist          text NOT NULL,
    rights_note     text NOT NULL,
    status          text NOT NULL CHECK (status IN ('uploading', 'processing', 'ready', 'failed', 'removed')),
    failure_reason  text NOT NULL DEFAULT '',
    upload_id       text NOT NULL DEFAULT '',
    original_bytes  bigint NOT NULL CHECK (original_bytes > 0),
    has_original    boolean NOT NULL,
    kind            text NOT NULL DEFAULT '' CHECK (kind IN ('', 'audio', 'video')),
    duration_milliseconds bigint NOT NULL DEFAULT 0,
    published_bytes bigint NOT NULL DEFAULT 0,
    playable_key    text NOT NULL DEFAULT '',
    voice_track_key text NOT NULL DEFAULT '',
    created_at      timestamptz NOT NULL,
    changed_at      timestamptz NOT NULL,
    CHECK (status <> 'ready' OR (kind <> '' AND duration_milliseconds > 0 AND playable_key <> ''))
);
CREATE INDEX recordings_unfinished ON recordings (status, changed_at) WHERE status IN ('uploading', 'processing', 'removed') OR has_original;

-- What the staff put together, as they wrote it. New choices, such as a singer
-- or a lounge of one's own, need no new columns.
CREATE TABLE programmes (
    id         uuid PRIMARY KEY,
    seed       bigint NOT NULL,
    draft      jsonb NOT NULL,
    created_at timestamptz NOT NULL
);

-- No cascade from the recording: the database itself refuses to lose a song.
CREATE TABLE programme_recordings (
    programme_id uuid NOT NULL REFERENCES programmes ON DELETE CASCADE,
    recording_id uuid NOT NULL REFERENCES recordings,
    PRIMARY KEY (programme_id, recording_id)
);
CREATE INDEX programme_recordings_recording ON programme_recordings (recording_id);

CREATE TABLE show_recordings (
    show_id      uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    recording_id uuid NOT NULL REFERENCES recordings ON DELETE CASCADE,
    PRIMARY KEY (show_id, recording_id)
);
CREATE INDEX show_recordings_recording ON show_recordings (recording_id);

-- +goose Down
DROP TABLE show_recordings, programme_recordings, programmes, recordings;
