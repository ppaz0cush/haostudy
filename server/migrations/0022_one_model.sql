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

-- What a concept is and has in Tech and Life. Nothing checks here whether the type, or the topic above, exists, because tables from before must not need newer ones. Whoever reads leaves
-- out what does not.
ALTER TABLE concepts ADD COLUMN type_id TEXT;
ALTER TABLE concepts ADD COLUMN missed TEXT NOT NULL DEFAULT '';
-- A summary of its results.
ALTER TABLE concepts ADD COLUMN last_result TEXT;
ALTER TABLE concepts ADD COLUMN practiced_at TEXT;
ALTER TABLE concepts ADD COLUMN practice_count INTEGER NOT NULL DEFAULT 0;
-- The fields that the user has made, as JSON: {"<id of the field>":["<id of a choice>"] or "text" or "2027-01-31" or 5}.
ALTER TABLE concepts ADD COLUMN field_values TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(field_values));
ALTER TABLE topics ADD COLUMN parent_id TEXT;
ALTER TABLE relationships ADD COLUMN note TEXT NOT NULL DEFAULT '';

-- The facts about a concept. "fld_type" has the types as its choices; all others are of the user.
CREATE TABLE fields (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  holds TEXT NOT NULL,                   -- 'choices', 'text', 'number' or 'date'
  is_multiple INTEGER NOT NULL,          -- whether a concept can have several choices
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE choices (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  field_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, field_id) REFERENCES fields (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX choices_by_field ON choices (field_id);

-- The left side. A folder can be in another one, as deep as the user likes. Nothing checks here whether that exists: when two computers move folders at once, the app puts them right.
CREATE TABLE folders (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  parent_id TEXT,                        -- null on the first level
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- Lists of concepts, each with a filter of its own. They are tabs in a folder.
CREATE TABLE table_views (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  folder_id TEXT NOT NULL,
  name TEXT NOT NULL,
  filter TEXT NOT NULL CHECK (json_valid(filter)),
  columns TEXT NOT NULL CHECK (json_valid(columns)),  -- the shown ones, from left to right
  layout TEXT NOT NULL CHECK (json_valid(layout)),
  defaults TEXT NOT NULL CHECK (json_valid(defaults)),  -- what new concepts get that are made in it
  practice_order TEXT NOT NULL,          -- 'random' or 'weak'
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, folder_id) REFERENCES folders (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX table_views_by_folder ON table_views (folder_id);

-- Every time that the user has practiced a concept, for ever. Only Tech has them. They belong to their concept, which only the app looks after, as with "board_frames" (0014_board_frames.sql).
CREATE TABLE practice_results (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  practiced_at TEXT NOT NULL,
  rating TEXT,                           -- 'no', 'partly' or 'good'; null for an answer that was written and never rated
  previous_rating TEXT,                  -- what the last one was before
  document_id TEXT,                      -- an answer that was written, before answers were only said
  seconds INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX practice_results_by_concept ON practice_results (concept_id);

-- What everybody begins with, the same as in src/domain/starting-records.ts. Only Tech has questions.
INSERT INTO fields (workspace_id, id, name, holds, is_multiple, sort_order, created_at, updated_at, revision)
SELECT id, 'fld_type', 'Type', 'choices', 0, 0, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 1
FROM workspaces WHERE status IN ('current-tech', 'current-life');

INSERT INTO choices (workspace_id, id, field_id, name, color, sort_order, created_at, updated_at, revision)
SELECT w.id, t.column1, 'fld_type', t.column2, t.column3, t.column4, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 1
FROM workspaces w CROSS JOIN (VALUES
  ('cho_idea', 'idea', 'blue', 0),
  ('cho_wiki', 'wiki', 'teal', 1),
  ('cho_question', 'question', 'amber', 2),
  ('cho_template', 'template', 'gray', 3)
) t
WHERE w.status = 'current-tech' OR (w.status = 'current-life' AND t.column1 <> 'cho_question');

INSERT INTO folders (workspace_id, id, name, parent_id, sort_order, created_at, updated_at, revision)
SELECT w.id, t.column1, t.column2, NULL, t.column3, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 1
FROM workspaces w CROSS JOIN (VALUES ('fol_everything', 'Everything', 0), ('fol_questions', 'Questions', 1)) t
WHERE w.status = 'current-tech' OR (w.status = 'current-life' AND t.column1 = 'fol_everything');

INSERT INTO table_views (workspace_id, id, folder_id, name, filter, columns, layout, defaults, practice_order, sort_order, created_at, updated_at, revision)
SELECT w.id, t.column1, t.column2, t.column3,
  json_set('{"text":"","topicIds":[],"topicMatch":"any","typeIds":[],"statuses":[],"priorities":[],"results":[],"updated":{"type":"any"},"created":{"type":"any"},"practiced":{"type":"any"},"advanced":{"combinator":"and","rules":[]}}',
    '$.typeIds', json(t.column4)),
  t.column5, '{"sorting":[{"id":"title","desc":false}],"columnWidths":{}}', '{}', 'random', 0,
  '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 1
FROM workspaces w CROSS JOIN (VALUES
  ('tbv_everything', 'fol_everything', 'Everything', '[]', '["title","type","topics","status","priority","updated"]'),
  ('tbv_questions', 'fol_questions', 'Questions', '["cho_question"]', '["title","topics","priority","result","practiced","missed"]')
) t
WHERE w.status = 'current-tech' OR (w.status = 'current-life' AND t.column1 = 'tbv_everything');

-- What a filter looks for in the texts of fields, in the form in which the search has everything: {"missed":"…","<id of a field>":"…"}. SQLite cannot ignore accents. Null where there is none.
ALTER TABLE search_texts ADD COLUMN fields TEXT;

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
