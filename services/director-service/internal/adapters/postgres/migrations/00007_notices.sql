-- +goose Up
CREATE TABLE notice_switches (
    kind       text NOT NULL,
    channel    text NOT NULL CHECK (channel IN ('site', 'mail')),
    is_on      boolean NOT NULL,
    changed_at timestamptz NOT NULL,
    PRIMARY KEY (kind, channel)
);

CREATE TABLE mailboxes (
    guest_id        uuid PRIMARY KEY REFERENCES guests ON DELETE CASCADE,
    address         text NOT NULL,
    time_zone       text NOT NULL,
    off_code        text NOT NULL UNIQUE,
    is_confirmed    boolean NOT NULL DEFAULT false,
    code_hash       bytea NOT NULL,
    code_expires_at timestamptz NOT NULL,
    code_attempts   integer NOT NULL DEFAULT 0
);

CREATE TABLE show_wishes (
    show_id  uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    guest_id uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    wish     text NOT NULL CHECK (wish IN ('reminder', 'place')),
    asked_at timestamptz NOT NULL,
    told_at  timestamptz,
    PRIMARY KEY (show_id, guest_id)
);
CREATE INDEX show_wishes_guest ON show_wishes (guest_id);
CREATE INDEX show_wishes_waiting ON show_wishes (show_id, asked_at) WHERE wish = 'place' AND told_at IS NULL;

CREATE TABLE notices (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id        uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    show_id         uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    kind            text NOT NULL,
    reference       text NOT NULL,
    is_on_site      boolean NOT NULL,
    created_at      timestamptz NOT NULL,
    seen_at         timestamptz,
    mail_state      text NOT NULL CHECK (mail_state IN ('none', 'waiting', 'sent', 'given_up')),
    mail_attempts   integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL,
    useful_until    timestamptz NOT NULL,
    -- The same news is written down once, however often somebody finds it.
    UNIQUE (show_id, kind, guest_id, reference)
);
CREATE INDEX notices_guest ON notices (guest_id, created_at DESC);
CREATE INDEX notices_waiting ON notices (next_attempt_at) WHERE mail_state = 'waiting';
CREATE INDEX notices_created ON notices (created_at);

-- +goose Down
DROP TABLE notices, show_wishes, mailboxes, notice_switches;
