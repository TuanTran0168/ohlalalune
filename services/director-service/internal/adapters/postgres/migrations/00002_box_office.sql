-- +goose Up
CREATE TABLE ticket_sales (
    show_id      uuid PRIMARY KEY REFERENCES shows ON DELETE CASCADE,
    price_points bigint NOT NULL CHECK (price_points > 0),
    capacity     integer NOT NULL CHECK (capacity > 0),
    held         integer NOT NULL DEFAULT 0,
    is_open      boolean NOT NULL,
    -- The last line against selling a chair twice, whatever the code does.
    CHECK (held BETWEEN 0 AND capacity)
);

CREATE TABLE ticket_orders (
    id           uuid PRIMARY KEY,
    show_id      uuid NOT NULL REFERENCES shows ON DELETE CASCADE,
    guest_id     uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    price_points bigint NOT NULL CHECK (price_points > 0),
    status       text NOT NULL CHECK (status IN ('awaiting_payment', 'issued', 'declined', 'expired', 'withdrawn', 'refunding', 'refunded')),
    admitted_at  timestamptz,
    created_at   timestamptz NOT NULL,
    changed_at   timestamptz NOT NULL
);
CREATE UNIQUE INDEX ticket_orders_one_each ON ticket_orders (show_id, guest_id) WHERE status IN ('awaiting_payment', 'issued');
CREATE INDEX ticket_orders_guest ON ticket_orders (guest_id, show_id, created_at DESC);
CREATE INDEX ticket_orders_show ON ticket_orders (show_id, status);
CREATE INDEX ticket_orders_open ON ticket_orders (status, changed_at) WHERE status IN ('awaiting_payment', 'refunding');

-- What the wallet service last said. Only for showing it.
CREATE TABLE wallet_balances (
    guest_id uuid PRIMARY KEY REFERENCES guests ON DELETE CASCADE,
    points   bigint NOT NULL,
    revision bigint NOT NULL
);

CREATE TABLE point_vouchers (
    code         text PRIMARY KEY,
    points       bigint NOT NULL CHECK (points > 0),
    maximum_uses integer NOT NULL,
    used         integer NOT NULL DEFAULT 0,
    expires_at   timestamptz NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    CHECK (used BETWEEN 0 AND maximum_uses)
);

CREATE TABLE point_gifts (
    guest_id uuid NOT NULL REFERENCES guests ON DELETE CASCADE,
    source   text NOT NULL,
    given_at timestamptz NOT NULL,
    PRIMARY KEY (guest_id, source)
);

CREATE TABLE staff_accounts (
    id            uuid PRIMARY KEY,
    username      text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    role          text NOT NULL CHECK (role IN ('manager', 'usher')),
    is_active     boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff_sessions (
    token_hash bytea PRIMARY KEY,
    staff_id   uuid NOT NULL REFERENCES staff_accounts ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX staff_sessions_expired ON staff_sessions (expires_at);

CREATE TABLE staff_actions (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    staff_id   uuid NOT NULL REFERENCES staff_accounts,
    action     text NOT NULL,
    subject    text NOT NULL,
    details    jsonb NOT NULL,
    created_at timestamptz NOT NULL
);

-- +goose StatementBegin
CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'what the staff did is never changed or removed';
END $$;
-- +goose StatementEnd
CREATE TRIGGER staff_actions_are_final BEFORE UPDATE OR DELETE ON staff_actions
    FOR EACH ROW EXECUTE FUNCTION refuse_change();

-- +goose Down
DROP TABLE staff_actions, staff_sessions, staff_accounts, point_gifts, point_vouchers, wallet_balances, ticket_orders, ticket_sales;
DROP FUNCTION refuse_change;
