-- The book's text in passages. Quotes are looked up here, because searching a whole novel takes too long in a Worker.
CREATE TABLE passages (
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  page TEXT NOT NULL,
  n INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (story_id, page, n)
);
-- Raised to have the script written afresh. It is part of the cache key of the calls that write.
ALTER TABLE stories ADD COLUMN variant INTEGER NOT NULL DEFAULT 0;
-- The drawn narrator, once a person has approved it: {"closed","open","blink","mouth":[x,y,rx,ry],"eyes":[...]}
ALTER TABLE authors ADD COLUMN narrator TEXT;
-- Units saved in the old shape. The samples are remade for free.
DELETE FROM jobs WHERE stage LIKE 'ingest:%';
