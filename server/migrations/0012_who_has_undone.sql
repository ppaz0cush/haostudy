-- Who has taken back a job. An AI may do that for another one, because the user can ask it to, so he has to see who it was.
ALTER TABLE ai_jobs ADD COLUMN undone_by TEXT;        -- by its name, as in "changes"; "undone_at" is when that was
ALTER TABLE ai_jobs ADD COLUMN brought_back_at TEXT;  -- empty again when it is undone once more
ALTER TABLE ai_jobs ADD COLUMN brought_back_by TEXT;
-- 1: the user has undone it himself, so no AI brings it back.
ALTER TABLE ai_jobs ADD COLUMN undone_by_user INTEGER NOT NULL DEFAULT 0;
