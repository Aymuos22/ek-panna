-- A person approves the text before anything is recorded. wanted: a sample story that should stop too. Live ones always do.
ALTER TABLE stories ADD COLUMN review TEXT CHECK (review IN ('wanted','waiting','approved'));
-- The text as written and corrected, with the passage behind each scene: JSON, see Draft in shared/api.ts.
ALTER TABLE stories ADD COLUMN draft TEXT;
-- Raised by every change, so two open pages cannot overwrite each other.
ALTER TABLE stories ADD COLUMN draft_version INTEGER NOT NULL DEFAULT 0;
-- Scripts are written in other steps now. Unfinished sample stories are remade for free.
DELETE FROM jobs WHERE story_id IN (SELECT id FROM stories WHERE status != 'ready');
