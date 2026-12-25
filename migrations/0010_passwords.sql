-- Accounts can also be opened with an email address and a password, so google_id may now be empty.
-- login: the address in lower case. Nobody has checked who owns it, so it never joins a Google account and never makes an admin.
-- SQLite cannot loosen a column, so the table is made again. Everyone is signed out once.
CREATE TABLE accounts_new (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  google_id TEXT UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  login TEXT UNIQUE,
  salt TEXT,
  password_hash TEXT,
  recovery_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK ((google_id IS NULL) = (login IS NOT NULL)),
  CHECK (login IS NULL OR (salt IS NOT NULL AND password_hash IS NOT NULL AND recovery_hash IS NOT NULL))
);
INSERT INTO accounts_new (user_id, google_id, email, name, created_at) SELECT user_id, google_id, email, name, created_at FROM accounts;
DROP TABLE sessions;
DROP TABLE accounts;
ALTER TABLE accounts_new RENAME TO accounts;
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
-- Recent tries, to stop guessing. who is a hash of an email address or a network address. Rows go after 15 minutes, at the next try.
CREATE TABLE sign_in_tries (
  id INTEGER PRIMARY KEY,
  who TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX sign_in_tries_who ON sign_in_tries(who, at);
