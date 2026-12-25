-- One short trailer per book and language. check: finished, waiting for a person to publish it.
CREATE TABLE trailers (
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('making','check','ready','failed')),
  attempts INTEGER NOT NULL DEFAULT 1,
  job TEXT,
  -- Sound, subtitles and pictures.
  data TEXT NOT NULL,
  problems TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (book_id, language)
);
