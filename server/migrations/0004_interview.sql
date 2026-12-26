-- Links of a question to where it comes from, such as the problem at LeetCode.
CREATE TABLE question_references (
  workspace_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, question_id, id),
  FOREIGN KEY (workspace_id, question_id) REFERENCES questions (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- A question answered as in the interview: written and drawn from memory, against the clock. The text is an ordinary
-- document, so it has the same editor, history and trash as all others.
CREATE TABLE attempts (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  document_id TEXT,                      -- null as long as nothing was written
  review_id TEXT,                        -- null as long as it is not rated
  planned_minutes INTEGER,               -- null without a limit
  seconds INTEGER NOT NULL,              -- how long it took so far
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, question_id) REFERENCES questions (workspace_id, id),
  FOREIGN KEY (workspace_id, document_id) REFERENCES documents (workspace_id, id),
  FOREIGN KEY (workspace_id, review_id) REFERENCES question_reviews (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX attempts_by_question ON attempts (question_id);
