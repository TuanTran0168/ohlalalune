-- +goose Up

-- What the house and its rooms are drawn with. A change is a new row, never
-- another value, so that an old evening keeps the look it had.
CREATE TABLE theme_changes (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- NULL is the whole house.
    show_id    uuid REFERENCES shows ON DELETE CASCADE,
    -- NULL is a room that follows the house again.
    theme_key  text,
    starts_at  timestamptz NOT NULL,
    changed_by uuid NOT NULL REFERENCES staff_accounts,
    CHECK (show_id IS NOT NULL OR theme_key IS NOT NULL)
);
CREATE INDEX theme_changes_in_order ON theme_changes (show_id, starts_at);

CREATE TABLE theme_switches (
    theme_key  text PRIMARY KEY,
    is_on      boolean NOT NULL,
    changed_at timestamptz NOT NULL
);

-- +goose Down
DROP TABLE theme_switches;
DROP TABLE theme_changes;
