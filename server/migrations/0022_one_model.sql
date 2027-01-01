-- Tech and Life, the two workspaces that are to take the place of the other three (docs/redesign/model.md). They are workspaces like all others, with statuses of
-- their own, in which the word comes first, as in "current-wiki" (0019_wiki.sql says why). So the version of the app from before neither finds nor changes them, and
-- the other three stay exactly as they are.
CREATE UNIQUE INDEX workspaces_only_one_tech_is_current ON workspaces (status) WHERE status = 'current-tech';
CREATE UNIQUE INDEX workspaces_only_one_life_is_current ON workspaces (status) WHERE status = 'current-life';

-- What a workspace was converted from, as JSON, because Tech comes from two: [{"id":"wsp_…","revision":12},{"id":"wsp_…","revision":3}]. Whoever finds another
-- revision there knows that the user has gone on in the old one since. Null for a workspace that was never converted.
ALTER TABLE workspaces ADD COLUMN converted_from TEXT;
-- With which revision a workspace began. One that was converted can bring the history of the old ones along, and begins above all revisions in it. So a higher
-- `revision` means that something was stored since. All from before began with 1.
ALTER TABLE workspaces ADD COLUMN start_revision INTEGER NOT NULL DEFAULT 1;

-- They exist from the beginning. For the rest, see 0016_draft.sql.
INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at)
SELECT 'wsp_' || lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(6))),
  'current-' || t.column1, 1, 'start_' || t.column1, 1, 'start_' || t.column1, '2027-01-01T00:00:00.000Z'
FROM (VALUES ('tech'), ('life')) t;

-- The kinds of line (kinds of connection, in the old ones) that everybody begins with. Tech and Life do not share them. Only Tech has questions, which ask about something.
INSERT INTO relationship_types (workspace_id, id, name, inverse_name, directed, color, line, sort_order, created_at, updated_at, revision)
SELECT w.id, t.column1, t.column2, t.column3, t.column4, t.column5, t.column6, t.column7, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 1
FROM workspaces w CROSS JOIN (VALUES
  ('rlt_related', 'related to', 'related to', 0, 'gray', 'dotted', 0),
  ('rlt_uses', 'uses', 'used by', 1, 'blue', 'solid', 1),
  ('rlt_part-of', 'part of', 'contains', 1, 'teal', 'solid', 2),
  ('rlt_is-a', 'is a kind of', 'has variant', 1, 'indigo', 'solid', 3),
  ('rlt_depends-on', 'depends on', 'required by', 1, 'orange', 'solid', 4),
  ('rlt_enables', 'enables', 'enabled by', 1, 'green', 'solid', 5),
  ('rlt_implements', 'implements', 'implemented by', 1, 'purple', 'solid', 6),
  ('rlt_solves', 'solves', 'solved by', 1, 'green', 'dashed', 7),
  ('rlt_causes', 'causes', 'caused by', 1, 'red', 'dashed', 8),
  ('rlt_alternative-to', 'alternative to', 'alternative to', 0, 'amber', 'dashed', 9),
  ('rlt_contrasts-with', 'contrasts with', 'contrasts with', 0, 'pink', 'dotted', 10),
  ('rlt_asks-about', 'asks about', 'asked in', 1, 'gray', 'solid', 11)
) t
WHERE w.status = 'current-tech' OR (w.status = 'current-life' AND t.column1 <> 'rlt_asks-about');

-- To which concepts each text and each drawing leads, and which drawings a text shows, so that nobody has to take all of them apart to say where a concept is used.
-- It is derived, and server/uses keeps it up to date with the log of changes. As with search_texts (0002_search_texts.sql), there are no references to other tables.
CREATE TABLE uses (
  workspace_id TEXT NOT NULL,
  table_name TEXT NOT NULL,              -- "documents" or "drawings"
  record_id TEXT NOT NULL,
  concept_ids TEXT NOT NULL,             -- JSON, each of them once. Nobody has looked whether they exist
  drawing_ids TEXT NOT NULL,             -- JSON, the same. Empty for a drawing
  format TEXT,                           -- of a drawing, such as "graph"
  PRIMARY KEY (workspace_id, table_name, record_id)
) STRICT, WITHOUT ROWID;

-- Which batch of the workspace "uses" has seen last. A workspace without a row here has none there.
CREATE TABLE uses_progress (
  workspace_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  head TEXT NOT NULL,
  form INTEGER NOT NULL                  -- raised when something else is taken for a use: then all of it is made again
) STRICT, WITHOUT ROWID;
