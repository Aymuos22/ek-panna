-- One plan per story and number of days, made once and then free for everyone.
CREATE TABLE reading_plans (
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  days INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('making','ready','failed')),
  attempts INTEGER NOT NULL DEFAULT 1,
  -- What the agent is working on, so that any later request can pick the answer up.
  job TEXT,
  -- For each day its last chapter and its question. Links are made from the stored source when it is read.
  plan TEXT CHECK (status <> 'ready' OR plan IS NOT NULL),
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (story_id, days)
);
CREATE INDEX reading_plans_day ON reading_plans(started_at);
