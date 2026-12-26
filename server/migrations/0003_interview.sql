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
