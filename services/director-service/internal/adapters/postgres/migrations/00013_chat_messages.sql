-- +goose Up

-- What people said to each other. The identifiers grow with the time, so they are
-- also the order. The name is not here: a guest who is forgotten takes it along,
-- and what they said stays without it.
CREATE TABLE chat_messages (
    id              uuid PRIMARY KEY,
    show_id         uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    channel_id      text NOT NULL,
    author_guest_id uuid REFERENCES guests ON DELETE SET NULL,
    message_text    text NOT NULL,
    sent_at         timestamptz NOT NULL
);
CREATE INDEX chat_messages_channel ON chat_messages (show_id, channel_id, id);
CREATE INDEX chat_messages_author ON chat_messages (author_guest_id);

-- +goose Down

DROP TABLE chat_messages;
