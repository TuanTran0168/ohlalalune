-- +goose Up
ALTER TABLE notice_switches DROP CONSTRAINT notice_switches_channel_check,
    ADD CONSTRAINT notice_switches_channel_check CHECK (channel IN ('site', 'mail', 'push'));

CREATE TABLE devices (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id   uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    endpoint   text NOT NULL UNIQUE,
    public_key text NOT NULL,
    secret     text NOT NULL,
    time_zone  text NOT NULL,
    seen_at    timestamptz NOT NULL
);
CREATE INDEX devices_guest ON devices (guest_id, seen_at DESC);

-- A queue: a row goes when its notice has arrived, or is of no use any more.
CREATE TABLE pushes (
    notice_id       uuid NOT NULL REFERENCES notices ON DELETE CASCADE,
    device_id       uuid NOT NULL REFERENCES devices ON DELETE CASCADE,
    attempts        integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL,
    useful_until    timestamptz NOT NULL,
    PRIMARY KEY (notice_id, device_id)
);
CREATE INDEX pushes_waiting ON pushes (next_attempt_at);
CREATE INDEX pushes_device ON pushes (device_id);

-- +goose Down
DROP TABLE pushes, devices;
DELETE FROM notice_switches WHERE channel = 'push';
ALTER TABLE notice_switches DROP CONSTRAINT notice_switches_channel_check,
    ADD CONSTRAINT notice_switches_channel_check CHECK (channel IN ('site', 'mail'));
