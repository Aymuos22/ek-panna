-- Other spellings, comma separated, used only by search.
ALTER TABLE authors ADD COLUMN aliases TEXT NOT NULL DEFAULT '';
ALTER TABLE books ADD COLUMN aliases TEXT NOT NULL DEFAULT '';
-- Rights and source evidence.
ALTER TABLE authors ADD COLUMN death_source_url TEXT;
ALTER TABLE books ADD COLUMN text_chapters INTEGER;
ALTER TABLE books ADD COLUMN text_chars INTEGER;
