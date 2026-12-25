-- +goose Up
CREATE TABLE payments (
    id           text PRIMARY KEY,
    amount       bigint NOT NULL CHECK (amount > 0),
    currency     text NOT NULL,
    description  text NOT NULL,
    return_path  text NOT NULL,
    status       text NOT NULL CHECK (status IN ('requested', 'open', 'closing', 'closed', 'paid', 'refunding', 'refunded', 'refund_failed')),
    close_reason text NOT NULL DEFAULT '',
    session_id   text NOT NULL DEFAULT '',
    pay_url      text NOT NULL DEFAULT '',
    charge_id    text NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL,
    expires_at   timestamptz NOT NULL,

    -- When to go to the gateway next, and who may. A claim moves due_at to the end
    -- of its lease, so an instance that died gives its errand back by itself.
    due_at    timestamptz,
    failures  integer NOT NULL DEFAULT 0,
    is_nudged boolean NOT NULL DEFAULT false,

    -- Money without a trace at the gateway could not be given back.
    CHECK (status NOT IN ('paid', 'refunding', 'refunded', 'refund_failed') OR charge_id <> '')
);
CREATE INDEX payments_due ON payments (due_at) WHERE due_at IS NOT NULL;
CREATE UNIQUE INDEX payments_charge ON payments (charge_id) WHERE charge_id <> '';
CREATE INDEX payments_created ON payments (created_at);

-- Everything that ever happened to a payment.
CREATE TABLE payment_trail (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    payment_id text NOT NULL REFERENCES payments,
    status     text NOT NULL,
    reason     text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX payment_trail_payment ON payment_trail (payment_id, id);

-- +goose StatementBegin
CREATE FUNCTION refuse_trail_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'what happened to a payment is never changed or removed';
END $$;
-- +goose StatementEnd
CREATE TRIGGER payment_trail_is_final BEFORE UPDATE OR DELETE ON payment_trail
    FOR EACH ROW EXECUTE FUNCTION refuse_trail_change();
CREATE TRIGGER payment_trail_stays BEFORE TRUNCATE ON payment_trail
    FOR EACH STATEMENT EXECUTE FUNCTION refuse_trail_change();

-- +goose Down
DROP TABLE payment_trail, payments;
DROP FUNCTION refuse_trail_change;
