-- Wikidata item numbers, so a requested book or author is recognised if we already have it.
ALTER TABLE authors ADD COLUMN wikidata_id TEXT;
ALTER TABLE books ADD COLUMN wikidata_id TEXT;
CREATE UNIQUE INDEX authors_wikidata ON authors(wikidata_id);
CREATE UNIQUE INDEX books_wikidata ON books(wikidata_id);
-- Requested books join the library once they have a story. source lists the Wikisource pages: {"host", "pages"}.
ALTER TABLE books ADD COLUMN requested INTEGER NOT NULL DEFAULT 0;
ALTER TABLE books ADD COLUMN source TEXT;
-- Set by a passed Turnstile check.
ALTER TABLE users ADD COLUMN verified_until TEXT;
-- One row per person, book and language. The other in-between statuses are read from the story's own progress.
ALTER TABLE requests ADD COLUMN new_book INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX requests_one ON requests(user_id, book_id, language);
CREATE INDEX requests_story ON requests(book_id, language, status);
ALTER TABLE notifications ADD COLUMN pushed_at TEXT;
CREATE INDEX notifications_story ON notifications(story_id, pushed_at);
CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX push_user ON push_subscriptions(user_id);
CREATE INDEX link_clicks_user ON link_clicks(user_id, created_at);
-- Answers from Wikidata and Wikisource, kept for a day so repeated questions don't reach them.
CREATE TABLE lookups (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
