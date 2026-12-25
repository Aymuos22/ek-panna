-- Results of small units live in D1: KV can serve a stale "missing" for up to a minute.
ALTER TABLE jobs ADD COLUMN output TEXT;
ALTER TABLE stories ADD COLUMN run_id TEXT;
ALTER TABLE stories ADD COLUMN run_started_at TEXT;

-- Every provider result, keyed by a hash of its exact input. Media bytes are in file storage.
CREATE TABLE provider_cache (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX usage_story ON usage(story_id, unit);
