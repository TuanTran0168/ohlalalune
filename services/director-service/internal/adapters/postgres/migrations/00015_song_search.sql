-- +goose Up

-- Words as somebody types them in a hurry: no accents, no capitals, no marks.
-- It is here and not in the service, so that what is kept and what is looked
-- for always go through the same rule.
CREATE FUNCTION plain_words(words text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE RETURN
    btrim(regexp_replace(
        lower(translate(regexp_replace(normalize(words, NFD), '[\u0300-\u036f]', '', 'g'), 'Đđ', 'dd')),
        '[[:space:][:punct:]]+', ' ', 'g'));

-- Every word begins behind a space, so that a word is found by its beginning
-- and not by its middle. A row lives as long as the show does, so there are a
-- few thousand of them, and reading them all is faster than an index of trigrams.
ALTER TABLE show_songs
    ADD COLUMN title  text NOT NULL DEFAULT '',
    ADD COLUMN artist text NOT NULL DEFAULT '',
    ADD COLUMN words  text NOT NULL GENERATED ALWAYS AS (' ' || plain_words(title || ' ' || artist)) STORED;

UPDATE show_songs SET title = performed.title, artist = performed.artist
FROM performed_songs AS performed WHERE performed.show_id = show_songs.show_id AND performed.song_key = show_songs.song_key;

-- +goose Down
ALTER TABLE show_songs DROP COLUMN words, DROP COLUMN artist, DROP COLUMN title;
DROP FUNCTION plain_words;
