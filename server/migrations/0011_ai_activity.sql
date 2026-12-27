-- What AIs and other programs have changed for the user, so that he can see it and take it back. "changes" cannot tell: it knows only how
-- something was before, and forgets. Nothing here refers to anything else, because an AI can be disconnected and a record deleted for good.
CREATE TABLE ai_jobs (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  actor TEXT NOT NULL,                   -- the AI or key by its name, as in "changes"
  title TEXT NOT NULL,                   -- what the user has asked for; empty when a program has not said it
  started_at TEXT NOT NULL,
  changed_at TEXT NOT NULL,              -- the last change: after a while, the same words mean another job
  undone_at TEXT,                        -- when the user has taken it back; it gets no more changes since then
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX ai_jobs_by_title ON ai_jobs (workspace_id, session_id, title, started_at);

-- One row for everything that a job has done to a record until somebody else has changed it.
CREATE TABLE ai_changes (
  workspace_id TEXT NOT NULL,
  table_name TEXT NOT NULL,              -- as in "changes", or "settings"
  record_id TEXT NOT NULL,               -- the name of a setting
  first_revision INTEGER NOT NULL,       -- the first batch of it, and the last one
  revision INTEGER NOT NULL,
  job_id TEXT NOT NULL,                  -- what undoing has changed itself belongs to "<id>/undo"
  data_version INTEGER NOT NULL,         -- of the data format in which the records are written
  before TEXT,                           -- the record; for a text or drawing the batch that wrote this version; null: there was none
  after TEXT,                            -- the same for what the job has made of it; null: it was deleted
  undone INTEGER NOT NULL DEFAULT 0,     -- 1: nothing of it is left to be taken back; 2: something has stayed
  stayed TEXT,                           -- what that is, and why, as JSON
  PRIMARY KEY (workspace_id, table_name, record_id, first_revision)
) STRICT, WITHOUT ROWID;
CREATE INDEX ai_changes_by_job ON ai_changes (workspace_id, job_id);
