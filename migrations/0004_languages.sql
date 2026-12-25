-- Decides the stock voice, and the grammar when the narrator says "I".
ALTER TABLE authors ADD COLUMN narrator_gender TEXT CHECK (narrator_gender IN ('male','female'));
