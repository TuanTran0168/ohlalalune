-- +goose Up

-- Up to how many guests a music room is filled with simulated ones. They are not
-- stored anywhere else. It is here and not in rooms, because a room that was
-- opened from a file has no row there.
ALTER TABLE shows
    ADD COLUMN company_seats integer NOT NULL DEFAULT 0
        CHECK (company_seats BETWEEN 0 AND 60 AND (company_seats = 0 OR mode = 'loop'));
CREATE INDEX shows_with_company ON shows (id) WHERE company_seats > 0 AND status = 'scheduled';

-- +goose Down

ALTER TABLE shows DROP COLUMN company_seats;
