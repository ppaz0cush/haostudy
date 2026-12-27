-- Pages that the user puts into Knowledge, Questions and Boards, such as Java, and into these, such as Concurrency. There are
-- two levels, which the app takes care of (src/domain/operations/subpages.ts).
CREATE TABLE subpages (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  scope TEXT NOT NULL,                   -- what it lists: 'concepts', 'questions' or 'boards'
  parent_id TEXT,                        -- null on the first level
  name TEXT NOT NULL,
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, parent_id) REFERENCES subpages (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- What is on them. Nothing checks here whether the concept or the view exists: the version of the app before this one does
-- not know these tables, and could not delete a concept that is on a subpage otherwise. Rows that are left over from that
-- mean nothing, and go together with the subpage (`writeRecords`).
CREATE TABLE concept_subpages (
  workspace_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  subpage_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, concept_id, subpage_id),
  FOREIGN KEY (workspace_id, subpage_id) REFERENCES subpages (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX concept_subpages_by_subpage ON concept_subpages (subpage_id);

-- The same for questions, on the pages in Questions.
CREATE TABLE question_subpages (
  workspace_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  subpage_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, question_id, subpage_id),
  FOREIGN KEY (workspace_id, subpage_id) REFERENCES subpages (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX question_subpages_by_subpage ON question_subpages (subpage_id);

-- And for boards, on the pages in Boards.
CREATE TABLE board_subpages (
  workspace_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  subpage_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, board_id, subpage_id),
  FOREIGN KEY (workspace_id, subpage_id) REFERENCES subpages (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX board_subpages_by_subpage ON board_subpages (subpage_id);

-- A view without a row here belongs to the main page.
CREATE TABLE saved_view_subpages (
  workspace_id TEXT NOT NULL,
  view_id TEXT NOT NULL,
  subpage_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, view_id, subpage_id),
  FOREIGN KEY (workspace_id, subpage_id) REFERENCES subpages (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX saved_view_subpages_by_subpage ON saved_view_subpages (subpage_id);
