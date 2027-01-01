-- Everything that HaoStudy stores. This is the first migration of this database; the next one is 0002.
--
-- Rules, also for later migrations (docs/database.md explains them):
--   * Never change a migration that is on the website. Write a new one.
--   * No ON DELETE CASCADE. Rebuilding a table would silently delete the rows that refer to it. The application
--     deletes explicitly, and a forgotten reference is an error instead of a loss.
--   * No CHECK for vocabularies such as statuses. SQLite can only change one by rebuilding the table, so the
--     application checks them (src/contract/schemas.ts). A CHECK for what can never change is fine.
--   * Every index costs one more written row for each new record, and 100,000 a day have to be enough. So there is only
--     one where a statement needs it.
--   * An index for the rows that refer to something has only the column of the reference. With the workspace in front,
--     SQLite would ignore it when it checks references, and read the whole table for each record that is deleted.
--   * Each table of records has the columns "workspace_id", "id" and "revision". The rest is described once more, for
--     the code, in server/records/definitions.ts.

-- A complete state of everything in Tech or in Life. One of each is current; earlier ones stay until the user deletes them.
CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,                  -- importing, current or kept in Tech; the same with "-life" behind it in Life
  revision INTEGER NOT NULL,             -- raised by one with every saved batch
  head TEXT NOT NULL,                    -- the latest batch: tells whether somebody knows this very history
  log_revision INTEGER NOT NULL,         -- "changes" has everything that happened after this batch
  log_head TEXT NOT NULL,                -- the id of that batch
  source TEXT,                           -- where imported data came from, so that it is not imported twice
  created_at TEXT NOT NULL,
  kept_at TEXT,
  tidied_at TEXT                         -- when old entries of "changes" were deleted last
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX workspaces_only_one_tech_is_current ON workspaces (status) WHERE status = 'current';
CREATE UNIQUE INDEX workspaces_only_one_life_is_current ON workspaces (status) WHERE status = 'current-life';

-- FILES

-- Content of files is in object storage under its checksum, so equal files are stored once and none can be overwritten.
CREATE TABLE files (
  sha256 TEXT PRIMARY KEY,
  size INTEGER NOT NULL,
  stored_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;

-- How much all files take up together. Adding them up again for every new file would use up the reads of a day when a
-- backup with thousands of images is restored. The triggers keep it right, whoever changes "files".
CREATE TABLE files_total (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  bytes INTEGER NOT NULL
) STRICT;
CREATE TRIGGER files_total_grows AFTER INSERT ON files BEGIN
  UPDATE files_total SET bytes = bytes + new.size;
  -- The first file, or the first one in a copy that was made without this table.
  INSERT INTO files_total (id, bytes) SELECT 1, (SELECT sum(size) FROM files) WHERE NOT EXISTS (SELECT 1 FROM files_total);
END;
CREATE TRIGGER files_total_shrinks AFTER DELETE ON files BEGIN
  UPDATE files_total SET bytes = bytes - old.size;
END;

-- Files on their way into the storage. Their space is taken already, so that many at once cannot exceed the limit
-- together. An entry that stays belongs to an upload that has never ended: its file may be stored or not.
CREATE TABLE uploads (
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL,
  size INTEGER NOT NULL,
  started_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;

-- RECORDS

-- The files of the user, by their names. Several can have the same content.
CREATE TABLE attachments (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL REFERENCES files (sha256),
  created_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX attachments_by_file ON attachments (sha256);

-- Everything that is drawn: in Excalidraw, a mindmap or a knowledge graph. "content" is JSON exactly as its editor wrote
-- it, with the name and version of its format. "conflicts" are versions that were made elsewhere at the same time.
CREATE TABLE drawings (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  content TEXT NOT NULL CHECK (json_valid(content)),
  preview TEXT,
  conflicts TEXT NOT NULL CHECK (json_valid(conflicts)),
  plain_text TEXT NOT NULL,              -- for search, derived from the content
  written_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT;

-- The pages of concepts. "blocks" is JSON exactly as the app wrote it, also with kinds of blocks that this version does not know.
CREATE TABLE documents (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  format TEXT NOT NULL,
  format_version INTEGER NOT NULL,
  blocks TEXT NOT NULL CHECK (json_valid(blocks)),
  plain_text TEXT NOT NULL,              -- for search, derived from the blocks
  written_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT;

-- What concepts are about, for example Java. A topic can be in another one. Nothing checks here whether that exists, also for
-- folders: when two computers move them at once, the app puts them right.
CREATE TABLE topics (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  parent_id TEXT,                        -- null on the first level
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- Everything that the user knows, wants to know or is asked. Its page is in "documents" as soon as something was written.
CREATE TABLE concepts (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  type_id TEXT,                          -- one of the "choices" of "fld_type". Nothing checks here whether it exists; whoever reads leaves it out then
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  missed TEXT NOT NULL,                  -- what the user still misses when he practices it
  document_id TEXT,
  last_result TEXT,                      -- a summary of its "practice_results"
  practiced_at TEXT,
  practice_count INTEGER NOT NULL,
  -- The fields that the user has made: {"<id of the field>":["<id of a choice>"] or "text" or "2027-01-31" or 5}.
  field_values TEXT NOT NULL CHECK (json_valid(field_values)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  dates_set_at TEXT,                     -- when the user has chosen the dates himself; null when they are what has happened
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, document_id) REFERENCES documents (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX concepts_by_document ON concepts (document_id) WHERE document_id IS NOT NULL;

-- The first topic of a concept gives it its color, so the order matters.
CREATE TABLE concept_topics (
  workspace_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, concept_id, topic_id),
  FOREIGN KEY (workspace_id, concept_id) REFERENCES concepts (workspace_id, id),
  FOREIGN KEY (workspace_id, topic_id) REFERENCES topics (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX concept_topics_by_topic ON concept_topics (topic_id);

-- Kinds of line between concepts, for example "is part of".
CREATE TABLE relationship_types (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  inverse_name TEXT NOT NULL,            -- as the other end says it: "contains"
  directed INTEGER NOT NULL,
  color TEXT NOT NULL,
  line TEXT NOT NULL,
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- Lines. They belong to the concepts, and every drawing that has both of them can show them.
CREATE TABLE relationships (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  type_id TEXT NOT NULL,
  directed INTEGER NOT NULL,
  label TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, source_id) REFERENCES concepts (workspace_id, id),
  FOREIGN KEY (workspace_id, target_id) REFERENCES concepts (workspace_id, id),
  FOREIGN KEY (workspace_id, type_id) REFERENCES relationship_types (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX relationships_by_source ON relationships (source_id);
CREATE INDEX relationships_by_target ON relationships (target_id);

-- The facts about a concept. "fld_type" has the types as its choices; all others are of the user.
CREATE TABLE fields (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  holds TEXT NOT NULL,                   -- choices, text, number or date
  is_multiple INTEGER NOT NULL,          -- whether a concept can have several choices
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE choices (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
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

-- The left side. A folder can be in another one, as deep as the user likes.
CREATE TABLE folders (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  parent_id TEXT,                        -- null on the first level
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- Lists of concepts, each with a filter of its own. They are tabs in a folder. What is JSON here has a shape that belongs to the app.
CREATE TABLE table_views (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  folder_id TEXT NOT NULL,
  name TEXT NOT NULL,
  filter TEXT NOT NULL CHECK (json_valid(filter)),
  columns TEXT NOT NULL CHECK (json_valid(columns)),    -- the shown ones, from left to right
  layout TEXT NOT NULL CHECK (json_valid(layout)),      -- how they are sorted, and how wide they are
  defaults TEXT NOT NULL CHECK (json_valid(defaults)),  -- what new concepts get that are made in it
  practice_order TEXT NOT NULL,          -- random or weak
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, folder_id) REFERENCES folders (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX table_views_by_folder ON table_views (folder_id);

-- Every time that the user has practiced a concept, for ever: it cannot be reconstructed, and spaced repetition would need it. Only Tech has them.
CREATE TABLE practice_results (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  practiced_at TEXT NOT NULL,
  rating TEXT NOT NULL,                  -- no, partly or good
  previous_rating TEXT,                  -- what the last one was before
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, concept_id) REFERENCES concepts (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX practice_results_by_concept ON practice_results (concept_id);

-- HISTORY

-- Every change of a record: what other computers have missed, and what the trash can bring back.
CREATE TABLE changes (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  revision INTEGER NOT NULL,             -- the batch it belongs to
  table_name TEXT NOT NULL,              -- as in the API, for example "tableViews"
  record_id TEXT NOT NULL,
  kind TEXT NOT NULL,                    -- create, update, delete, or lost: an edit that a later one has overruled
  batch_id TEXT NOT NULL,                -- chosen by the client, which recognizes its own work by it
  step_id TEXT,                          -- the same for everything that was changed by one deletion: one entry of the trash
  at TEXT NOT NULL,
  actor TEXT NOT NULL,                   -- who made it
  data_version INTEGER NOT NULL,         -- of the data format in which "before" is written
  before TEXT,                           -- the record as it was, or the lost version; not for documents and drawings
  PRIMARY KEY (workspace_id, revision, table_name, record_id, kind)
) STRICT, WITHOUT ROWID;
CREATE INDEX changes_deletions ON changes (workspace_id, table_name, record_id, revision) WHERE kind = 'delete';
CREATE INDEX changes_by_record ON changes (workspace_id, table_name, record_id, revision) WHERE before IS NOT NULL;
CREATE INDEX changes_by_step ON changes (workspace_id, step_id) WHERE step_id IS NOT NULL;

-- Earlier versions of documents and drawings: the record as JSON, compressed with gzip unless it is very long.
CREATE TABLE content_versions (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  revision INTEGER NOT NULL,             -- the batch that wrote this version
  written_at TEXT NOT NULL,
  written_by TEXT NOT NULL,
  replaced_at TEXT NOT NULL,
  size INTEGER NOT NULL,                 -- before compression
  refers_to TEXT NOT NULL,               -- ids of the files and drawings in it, which must be kept as well
  data_version INTEGER NOT NULL,         -- of the data format in which "record" is written
  record ANY NOT NULL,                   -- a blob when it is compressed, otherwise text. Last, so that nobody reads past it
  PRIMARY KEY (workspace_id, table_name, record_id, revision)
) STRICT;

-- DERIVED: everything here can be made again from the records, so nothing is lost with it. Therefore nothing refers to other tables.

-- Every text in the form in which it is searched, without capital letters and accents. Doing that anew for each search took
-- seconds. The search itself keeps them up to date (server/search/texts.ts).
CREATE TABLE search_texts (
  workspace_id TEXT NOT NULL,
  table_name TEXT NOT NULL,              -- as in "changes": "concepts", "topics", "documents" or "drawings"
  record_id TEXT NOT NULL,
  title TEXT NOT NULL,                   -- empty for documents and drawings
  document_id TEXT,                      -- where the page of a concept is
  drawing_ids TEXT,                      -- JSON, only for documents that show drawings
  -- What a filter looks for in the texts of fields: {"missed":"…","<id of a field>":"…"}. Null where there is none.
  fields TEXT,
  text TEXT NOT NULL,                    -- last, so that nobody reads past it
  PRIMARY KEY (workspace_id, table_name, record_id)
) STRICT, WITHOUT ROWID;

-- Which batch of the workspace "search_texts" has seen last.
CREATE TABLE search_progress (
  workspace_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  head TEXT NOT NULL,
  form INTEGER NOT NULL                  -- raised when the texts are prepared in another way: then all are made again
) STRICT, WITHOUT ROWID;

-- To which concepts each page and each drawing leads, and which drawings a page shows, so that nobody has to take all of them
-- apart to say where a concept is used. server/uses keeps it up to date with the log of changes.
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

-- SETTINGS AND ACCESS: they belong to no workspace.

-- What the user has chosen in the settings. Replacing the data keeps the theme.
CREATE TABLE settings (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;

-- The password is never stored, only a hash of a key that the browser derives from it (server/auth/README.md).
CREATE TABLE credentials (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  salt TEXT NOT NULL,
  iterations INTEGER NOT NULL,
  verifier TEXT NOT NULL,
  changed_at TEXT NOT NULL
) STRICT;

-- Browsers that are signed in, keys for programs, and AIs that the user has connected. Only a hash of their secret is stored.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  kind TEXT NOT NULL,                    -- browser, key or ai
  name TEXT NOT NULL,
  permission TEXT NOT NULL,              -- read, or write: read and change
  client_id TEXT,                        -- how an AI names itself to the server; null for all others
  address TEXT,                          -- where an AI is, for the user, such as "chatgpt.com"; null for all others
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  expires_at TEXT                        -- null: valid until it is deleted
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX sessions_by_token ON sessions (token_hash);

-- Browsers in which somebody has signed in before. Wrong passwords that others try do not keep the user out there.
CREATE TABLE known_browsers (
  token_hash TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;

-- How many wrong passwords were tried lately. One row for each place, so that refusing more of them reads almost nothing.
CREATE TABLE failed_sign_ins (
  client TEXT PRIMARY KEY,               -- an address, the hash of a known browser, or * for all others together
  attempts INTEGER NOT NULL,
  until TEXT NOT NULL                    -- when counting starts again
) STRICT, WITHOUT ROWID;
CREATE INDEX failed_sign_ins_by_time ON failed_sign_ins (until);

-- What a program was told about a change it made, for the case that the answer got lost and it asks again. Only for a day,
-- and never needed in a backup.
CREATE TABLE remembered_answers (
  session_id TEXT NOT NULL,              -- who asked; no reference, because taking back a key must always work
  key TEXT NOT NULL,                     -- chosen by the program
  request TEXT NOT NULL,                 -- a checksum, to notice when a key is used for something else
  answer TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (session_id, key)
) STRICT, WITHOUT ROWID;
CREATE INDEX remembered_answers_by_time ON remembered_answers (at);

-- What an AI gets after the user has let it in, each for a while. Only hashes are stored.
CREATE TABLE ai_tokens (
  token_hash TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,              -- the AI; no reference, because disconnecting it must always work
  kind TEXT NOT NULL,                    -- code, access or refresh
  expires_at TEXT NOT NULL,
  used_at TEXT,                          -- when a code or a refresh token was exchanged for others
  request TEXT                           -- for a code: what the exchange has to repeat, as JSON
) STRICT, WITHOUT ROWID;
CREATE INDEX ai_tokens_by_session ON ai_tokens (session_id);

-- WHAT AIS HAVE DONE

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
  undone_at TEXT,                        -- when it was taken back; it gets no more changes since then
  undone_by TEXT,                        -- by its name, as in "changes": an AI may do that for another one, when the user asks it to
  undone_by_user INTEGER NOT NULL DEFAULT 0,  -- 1: he has done it himself, so no AI brings it back
  brought_back_at TEXT,                  -- empty again when it is undone once more
  brought_back_by TEXT,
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
  before TEXT,                           -- the record; for a page or drawing the batch that wrote this version; null: there was none
  after TEXT,                            -- the same for what the job has made of it; null: it was deleted
  undone INTEGER NOT NULL DEFAULT 0,     -- 1: nothing of it is left to be taken back; 2: something has stayed
  stayed TEXT,                           -- what that is, and why, as JSON
  PRIMARY KEY (workspace_id, table_name, record_id, first_revision)
) STRICT, WITHOUT ROWID;
CREATE INDEX ai_changes_by_job ON ai_changes (workspace_id, job_id);

-- RENDER

-- HTML pages that everybody can open who has the link, see docs/decisions/0020-render.md. They belong to no workspace. Their HTML is
-- stored like every other file, under its checksum.
CREATE TABLE render_pages (
  id TEXT PRIMARY KEY,
  link TEXT NOT NULL,                    -- what stands in the address of the page
  title TEXT NOT NULL,
  sha256 TEXT NOT NULL REFERENCES files (sha256),
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;
-- Strangers ask for links as well, also for some that do not exist. With this, that costs next to nothing.
CREATE UNIQUE INDEX render_pages_by_link ON render_pages (link);
CREATE INDEX render_pages_by_file ON render_pages (sha256);

-- WHAT EVERYBODY BEGINS WITH, the same as in src/domain/starting-records.ts. Only Tech has questions.

INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at)
SELECT 'wsp_' || lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(6))),
  t.column1, 1, 'start_' || t.column2, 1, 'start_' || t.column2, '2027-01-01T00:00:00.000Z'
FROM (VALUES ('current', 'tech'), ('current-life', 'life')) t;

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
WHERE w.status = 'current' OR t.column1 <> 'rlt_asks-about';

INSERT INTO fields (workspace_id, id, name, holds, is_multiple, sort_order, created_at, updated_at, revision)
SELECT id, 'fld_type', 'Type', 'choices', 0, 0, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 1
FROM workspaces;

INSERT INTO choices (workspace_id, id, field_id, name, color, sort_order, created_at, updated_at, revision)
SELECT w.id, t.column1, 'fld_type', t.column2, t.column3, t.column4, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 1
FROM workspaces w CROSS JOIN (VALUES
  ('cho_idea', 'idea', 'blue', 0),
  ('cho_wiki', 'wiki', 'teal', 1),
  ('cho_question', 'question', 'amber', 2),
  ('cho_template', 'template', 'gray', 3)
) t
WHERE w.status = 'current' OR t.column1 <> 'cho_question';

INSERT INTO folders (workspace_id, id, name, parent_id, sort_order, created_at, updated_at, revision)
SELECT w.id, t.column1, t.column2, NULL, t.column3, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 1
FROM workspaces w CROSS JOIN (VALUES ('fol_everything', 'Everything', 0), ('fol_questions', 'Questions', 1)) t
WHERE w.status = 'current' OR t.column1 <> 'fol_questions';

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
WHERE w.status = 'current' OR t.column1 <> 'tbv_questions';
