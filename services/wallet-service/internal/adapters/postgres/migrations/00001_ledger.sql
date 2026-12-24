-- +goose Up
CREATE TABLE wallets (
    guest_id   uuid PRIMARY KEY,
    balance    bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
    revision   bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- What every command was answered with. Rows are never removed: a command that
-- comes back after months must still not be carried out twice.
CREATE TABLE processed_commands (
    command_id      text PRIMARY KEY,
    guest_id        uuid NOT NULL REFERENCES wallets,
    kind            text NOT NULL CHECK (kind IN ('charge', 'refund', 'gift')),
    points          bigint NOT NULL CHECK (points > 0),
    reference_id    text NOT NULL,
    decline_reason  text NOT NULL DEFAULT '',
    balance_after   bigint NOT NULL,
    wallet_revision bigint NOT NULL,
    processed_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ledger_entries (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    command_id    text NOT NULL UNIQUE REFERENCES processed_commands,
    guest_id      uuid NOT NULL REFERENCES wallets,
    kind          text NOT NULL,
    movement      bigint NOT NULL CHECK (movement <> 0),
    balance_after bigint NOT NULL CHECK (balance_after >= 0),
    reference_id  text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_entries_guest ON ledger_entries (guest_id, id);
CREATE INDEX ledger_entries_reference ON ledger_entries (guest_id, reference_id) WHERE kind <> 'gift';

-- A ledger that can be corrected is not a ledger. A mistake is put right with
-- another entry.
-- +goose StatementBegin
CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'ledger entries are never changed or removed';
END $$;
-- +goose StatementEnd
CREATE TRIGGER ledger_entries_are_final BEFORE UPDATE OR DELETE ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION refuse_change();
CREATE TRIGGER ledger_entries_stay BEFORE TRUNCATE ON ledger_entries
    FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();

CREATE TABLE outbox_messages (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shard        smallint NOT NULL,
    topic        text NOT NULL,
    message_key  text NOT NULL,
    payload      jsonb,
    created_at   timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
);
CREATE INDEX outbox_messages_unpublished ON outbox_messages (shard, id) WHERE published_at IS NULL;
CREATE INDEX outbox_messages_published ON outbox_messages (published_at) WHERE published_at IS NOT NULL;

-- +goose Down
DROP TABLE outbox_messages, ledger_entries, processed_commands, wallets;
DROP FUNCTION refuse_change;
