-- +goose Up
CREATE TABLE season_switches (
    season_key text PRIMARY KEY,
    is_on      boolean NOT NULL,
    changed_at timestamptz NOT NULL
);

-- +goose Down
DROP TABLE season_switches;
