-- The line from the book behind each card, in its own language, and our translation of it.
ALTER TABLE flashcards ADD COLUMN quote TEXT NOT NULL DEFAULT '';
ALTER TABLE flashcards ADD COLUMN quote_translated TEXT;
-- Shop links a person has checked: {"hi-IN": {"amazon": "https://..."}}. Without one the app links to a search.
ALTER TABLE books ADD COLUMN buy_links TEXT;
-- Nothing is deployed yet, so only local sample stories exist. Finish them again so they get cards. Other units are kept.
DELETE FROM jobs WHERE stage IN ('master', 'manifest');
UPDATE stories SET status = 'pending', run_id = NULL;
