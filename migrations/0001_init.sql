-- Times are ISO 8601 UTC text. Languages are BCP-47 codes, checked against config in code.
CREATE TABLE authors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_native TEXT,
  birth_year INTEGER,
  death_year INTEGER,
  portrait_source_url TEXT,
  portrait_license TEXT,
  character_image_key TEXT,
  voice TEXT
);

CREATE TABLE genres (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE books (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES authors(id),
  genre_id TEXT REFERENCES genres(id),
  title TEXT NOT NULL,
  title_native TEXT,
  description TEXT,
  original_language TEXT NOT NULL,
  published_year INTEGER,
  -- Evidence for the rights check. A translated text needs its translator's death year.
  text_language TEXT NOT NULL,
  text_source_url TEXT NOT NULL,
  text_license TEXT NOT NULL,
  translator TEXT,
  translator_death_year INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX books_author ON books(author_id);
CREATE INDEX books_genre ON books(genre_id);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE stories (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id),
  language TEXT NOT NULL,
  title TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','generating','ready','failed')),
  manifest_key TEXT,
  duration_ms INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (book_id, language)
);

CREATE TABLE scenes (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  part TEXT NOT NULL DEFAULT 'story' CHECK (part IN ('story','teaser')),
  position INTEGER NOT NULL,
  title TEXT,
  narration TEXT NOT NULL,
  image_key TEXT,
  audio_key TEXT,
  duration_ms INTEGER,
  UNIQUE (story_id, part, position)
);

CREATE TABLE flashcards (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  reasoning TEXT NOT NULL,
  -- A named critic may appear only with a stored source.
  attributed_to TEXT,
  source_url TEXT,
  CHECK (attributed_to IS NULL OR source_url IS NOT NULL),
  UNIQUE (story_id, position)
);

CREATE TABLE requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  book_id TEXT REFERENCES books(id),
  title TEXT NOT NULL,
  author TEXT,
  language TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','checking','writing','illustrating','narrating','delayed','ready','failed')),
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX requests_user ON requests(user_id, created_at);
CREATE INDEX requests_status ON requests(status);

-- One row per pipeline stage, so a rerun can skip finished work.
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','paused','done','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  output_key TEXT,
  error TEXT,
  resume_after TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (story_id, stage)
);
CREATE INDEX jobs_status ON jobs(status, resume_after);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT REFERENCES requests(id),
  story_id TEXT REFERENCES stories(id),
  message TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX notifications_user ON notifications(user_id, read_at);

CREATE TABLE feedback (
  user_id TEXT NOT NULL REFERENCES users(id),
  story_id TEXT NOT NULL REFERENCES stories(id),
  stars INTEGER CHECK (stars BETWEEN 1 AND 5),
  wants_to_read TEXT CHECK (wants_to_read IN ('yes','maybe','no')),
  comment TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (user_id, story_id)
);

CREATE TABLE link_clicks (
  id INTEGER PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id),
  user_id TEXT REFERENCES users(id),
  language TEXT,
  target TEXT NOT NULL CHECK (target IN ('amazon','flipkart','free')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX link_clicks_book ON link_clicks(book_id, target);

-- Provider spend, summed per UTC day by the quota guards.
CREATE TABLE usage (
  id INTEGER PRIMARY KEY,
  day TEXT NOT NULL DEFAULT (date('now')),
  provider TEXT NOT NULL,
  operation TEXT NOT NULL,
  unit TEXT NOT NULL CHECK (unit IN ('inr','neurons')),
  amount REAL NOT NULL CHECK (amount >= 0),
  story_id TEXT REFERENCES stories(id) ON DELETE SET NULL
);
CREATE INDEX usage_day ON usage(day, provider);
