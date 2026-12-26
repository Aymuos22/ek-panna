-- Talk to the author. What an answer may be based on: a novel ("book:<id>") or an author's essays or letters ("author:<id>"), cut into short passages.
-- Their vectors are one file per corpus in file storage: the passages in the order (part, n), then the events.
-- counts: passages in each part, JSON. targets: for each event the place of its passage in the whole corpus, JSON.
CREATE TABLE chat_corpora (
  id TEXT PRIMARY KEY,
  counts TEXT NOT NULL,
  targets TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE TABLE chat_passages (
  corpus TEXT NOT NULL,
  part INTEGER NOT NULL,
  n INTEGER NOT NULL,
  place TEXT NOT NULL,
  url TEXT NOT NULL,
  text TEXT NOT NULL,
  -- What happens in it, from the events the story was made with, JSON. Each was found by a quote from this very passage.
  events TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (corpus, part, n)
) WITHOUT ROWID;
-- How an author speaks and thinks, every line with the passage it comes from. Nobody meets the author before a person has approved it.
CREATE TABLE chat_profiles (
  author_id TEXT PRIMARY KEY REFERENCES authors(id) ON DELETE CASCADE,
  items TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','approved')),
  version INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE chats (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id),
  language TEXT NOT NULL,
  -- What was said up to the message summed_to, for the model.
  summary TEXT NOT NULL DEFAULT '',
  summed_to INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX chats_user ON chats(user_id, book_id);
CREATE INDEX chats_age ON chats(updated_at);
CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  who TEXT NOT NULL CHECK (who IN ('reader','author')),
  -- ending: an imagined one, and always shown as such
  kind TEXT NOT NULL CHECK (kind IN ('say','ending')),
  language TEXT NOT NULL,
  text TEXT NOT NULL,
  -- The passages the answer names, JSON: [corpus, part, n]
  passages TEXT NOT NULL DEFAULT '[]',
  guess INTEGER NOT NULL DEFAULT 0,
  left_out INTEGER NOT NULL DEFAULT 0,
  audio_key TEXT,
  audio_ms INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX chat_messages_chat ON chat_messages(chat_id, id);
-- For the daily limits. It says nothing about what was written, and deleting a chat doesn't give messages back. Rows go after a day.
CREATE TABLE chat_uses (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('message','voice')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX chat_uses_day ON chat_uses(kind, created_at);
