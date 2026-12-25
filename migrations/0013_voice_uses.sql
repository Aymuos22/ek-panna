-- Counts what people start by speaking, for the daily limits. What was said is never stored. Rows go after a day.
CREATE TABLE voice_uses (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('dictate','talk')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX voice_uses_day ON voice_uses(kind, created_at);
