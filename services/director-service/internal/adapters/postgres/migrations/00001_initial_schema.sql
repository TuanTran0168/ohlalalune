-- +goose Up
CREATE TABLE guests (
    id                  uuid PRIMARY KEY,
    display_name        text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 24),
    session_token_hash  bytea NOT NULL UNIQUE,
    is_invited          boolean NOT NULL DEFAULT false,
    moderation_revision bigint NOT NULL DEFAULT 0,
    created_at          timestamptz NOT NULL,
    last_seen_at        timestamptz NOT NULL
);
CREATE INDEX guests_last_seen ON guests (last_seen_at);

CREATE TABLE shows (
    id         uuid PRIMARY KEY,
    title      text NOT NULL,
    mode       text NOT NULL CHECK (mode IN ('once', 'loop')),
    status     text NOT NULL CHECK (status IN ('scheduled', 'finished', 'cancelled')),
    starts_at  timestamptz NOT NULL,
    revision   bigint NOT NULL CHECK (revision > 0),
    timeline   jsonb NOT NULL,
    retired_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shows_scheduled ON shows (starts_at) WHERE status = 'scheduled';
CREATE INDEX shows_conducted ON shows (starts_at) WHERE retired_at IS NULL AND mode = 'once';

CREATE TABLE show_requestable_performances (
    show_id               uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    performance_id        uuid NOT NULL,
    duration_milliseconds bigint NOT NULL CHECK (duration_milliseconds > 0),
    rights_note           text NOT NULL,
    performance           jsonb NOT NULL,
    PRIMARY KEY (show_id, performance_id)
);

CREATE TABLE show_events (
    show_id    uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    revision   bigint NOT NULL,
    kind       text NOT NULL,
    timeline   jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (show_id, revision)
);

CREATE TABLE show_leases (
    show_id    uuid PRIMARY KEY REFERENCES shows ON DELETE CASCADE,
    holder_id  text NOT NULL,
    expires_at timestamptz NOT NULL
);

CREATE TABLE show_table_counters (
    show_id     uuid PRIMARY KEY REFERENCES shows ON DELETE CASCADE,
    last_number integer NOT NULL
);

CREATE TABLE show_tables (
    id           uuid PRIMARY KEY,
    show_id      uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    table_number integer NOT NULL,
    position     text NOT NULL CHECK (position IN ('near_stage', 'middle', 'bar_counter')),
    area_id      text NOT NULL,
    invite_code  text NOT NULL UNIQUE,
    revision     bigint NOT NULL DEFAULT 0,
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (show_id, table_number),
    UNIQUE (show_id, id)
);

CREATE TABLE seat_assignments (
    show_id      uuid NOT NULL,
    table_id     uuid NOT NULL,
    chair_number smallint NOT NULL CHECK (chair_number BETWEEN 1 AND 4),
    guest_id     uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    seated_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (table_id, chair_number),
    UNIQUE (show_id, guest_id),
    -- Both columns together: a seat can never point at a table of another show.
    FOREIGN KEY (show_id, table_id) REFERENCES show_tables (show_id, id) ON DELETE CASCADE
);
CREATE INDEX seat_assignments_guest ON seat_assignments (guest_id);

CREATE TABLE song_requests (
    show_id        uuid NOT NULL,
    guest_id       uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    performance_id uuid NOT NULL,
    dedication_key text NOT NULL,
    requested_at   timestamptz NOT NULL,
    PRIMARY KEY (show_id, guest_id),
    FOREIGN KEY (show_id, performance_id) REFERENCES show_requestable_performances ON DELETE CASCADE
);
CREATE INDEX song_requests_guest ON song_requests (guest_id);

CREATE TABLE attendances (
    show_id        uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    guest_id       uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    segment_id     text NOT NULL,
    performance_id uuid NOT NULL,
    recorded_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (guest_id, show_id, segment_id)
);
CREATE INDEX attendances_show ON attendances (show_id);

CREATE TABLE guest_blocks (
    guest_id         uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    blocked_guest_id uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    PRIMARY KEY (guest_id, blocked_guest_id),
    CHECK (guest_id <> blocked_guest_id)
);
CREATE INDEX guest_blocks_blocked ON guest_blocks (blocked_guest_id);

CREATE TABLE guest_mutes (
    guest_id    uuid PRIMARY KEY REFERENCES guests ON DELETE CASCADE,
    muted_until timestamptz NOT NULL,
    reason      text NOT NULL
);

CREATE TABLE chat_reports (
    message_id        text NOT NULL,
    reporter_guest_id uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    show_id           uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    author_guest_id   uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    message_text      text NOT NULL,
    reason            text NOT NULL,
    created_at        timestamptz NOT NULL,
    PRIMARY KEY (message_id, reporter_guest_id)
);
CREATE INDEX chat_reports_author ON chat_reports (author_guest_id, created_at);
CREATE INDEX chat_reports_reporter ON chat_reports (reporter_guest_id);
CREATE INDEX chat_reports_show ON chat_reports (show_id, created_at);

CREATE TABLE outbox_messages (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shard        smallint NOT NULL,
    topic        text NOT NULL,
    message_key  text NOT NULL,
    payload      jsonb, -- NULL removes the key from a compacted topic
    created_at   timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
);
CREATE INDEX outbox_messages_unpublished ON outbox_messages (shard, id) WHERE published_at IS NULL;
CREATE INDEX outbox_messages_published ON outbox_messages (published_at) WHERE published_at IS NOT NULL;

-- +goose Down
DROP TABLE outbox_messages, chat_reports, guest_mutes, guest_blocks, attendances, song_requests,
    seat_assignments, show_tables, show_table_counters, show_leases, show_events,
    show_requestable_performances, shows, guests;
