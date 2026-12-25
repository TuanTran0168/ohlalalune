-- +goose Up
-- The instances that still run the version before know none of these columns, so
-- everything they write must mean "paid with points".
ALTER TABLE ticket_sales ADD COLUMN price_vnd bigint CHECK (price_vnd > 0);

ALTER TABLE ticket_orders
    ADD COLUMN method    text NOT NULL DEFAULT 'points' CHECK (method IN ('points', 'card')),
    ADD COLUMN price_vnd bigint CHECK (price_vnd > 0),
    ADD COLUMN pay_url   text NOT NULL DEFAULT '',
    ADD CHECK (method <> 'card' OR price_vnd IS NOT NULL),
    DROP CONSTRAINT ticket_orders_status_check,
    ADD CONSTRAINT ticket_orders_status_check CHECK (status IN
        ('awaiting_payment', 'issued', 'declined', 'expired', 'withdrawn', 'refunding', 'refunded', 'refund_failed', 'repaid'));
CREATE INDEX ticket_orders_refund_failed ON ticket_orders (changed_at) WHERE status = 'refund_failed';

-- +goose Down
DROP INDEX ticket_orders_refund_failed;
DELETE FROM ticket_orders WHERE method = 'card';
ALTER TABLE ticket_orders
    DROP CONSTRAINT ticket_orders_status_check,
    ADD CONSTRAINT ticket_orders_status_check CHECK (status IN ('awaiting_payment', 'issued', 'declined', 'expired', 'withdrawn', 'refunding', 'refunded')),
    DROP COLUMN pay_url, DROP COLUMN price_vnd, DROP COLUMN method;
ALTER TABLE ticket_sales DROP COLUMN price_vnd;
