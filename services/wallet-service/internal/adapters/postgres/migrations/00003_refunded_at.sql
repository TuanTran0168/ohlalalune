-- +goose Up
-- A bank can reject a refund weeks later, so this side keeps asking for a while.
-- The default is what Go calls "no time".
ALTER TABLE payments ADD COLUMN refunded_at timestamptz NOT NULL DEFAULT '0001-01-01 00:00:00+00';
UPDATE payments SET refunded_at = now(), due_at = now() WHERE status = 'refunded';

-- +goose Down
ALTER TABLE payments DROP COLUMN refunded_at;
