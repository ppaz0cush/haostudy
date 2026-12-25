-- Everything that HaoStudy stores.
--
-- Rules, also for later migrations (docs/database.md explains them):
--   * No ON DELETE CASCADE. Rebuilding a table would silently delete the rows that refer to it. The application
--     deletes explicitly, and a forgotten reference is an error instead of a loss.
--   * No CHECK for vocabularies such as statuses. SQLite can only change one by rebuilding the table, so the
--     application checks them (src/contract/schemas.ts). A CHECK for what can never change is fine.
--   * An index for the rows that refer to something has only the column of the reference. With the workspace in front,
--     SQLite would ignore it when it checks references, and read the whole table for each record that is deleted.
--   * Each table of records has the columns "workspace_id", "id" and "revision". The rest is described once more, for
--     the code, in server/records/definitions.ts. A test compares both.

-- A complete state of the user's data. One is current; earlier ones stay until the user deletes them.
CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,                  -- importing, current or kept
  revision INTEGER NOT NULL,             -- raised by one with every saved batch
  head TEXT NOT NULL,                    -- the latest batch: tells whether somebody knows this very history
  log_revision INTEGER NOT NULL,         -- "changes" has everything that happened after this batch
  log_head TEXT NOT NULL,                -- the id of that batch
  source TEXT,                           -- where imported data came from, so that it is not imported twice
  created_at TEXT NOT NULL,
  kept_at TEXT,
  tidied_at TEXT                         -- when old entries of "changes" were deleted last
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX workspaces_only_one_is_current ON workspaces (status) WHERE status = 'current';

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

-- "content" is JSON exactly as the drawing library exported it, with the name and version of its format. "conflicts"
-- are versions that were made elsewhere at the same time.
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

-- "blocks" is JSON exactly as the app wrote it, also with kinds of blocks that this version does not know.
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

-- The areas of knowledge, for example Java, in the order of the sidebar.
CREATE TABLE topics (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  color TEXT NOT NULL,
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- What the user knows something about. The text is in its document, which exists as soon as something was written.
CREATE TABLE concepts (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  document_id TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  dates_set_at TEXT,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, document_id) REFERENCES documents (workspace_id, id)
) STRICT, WITHOUT ROWID;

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

-- The links to other websites below a concept.
CREATE TABLE concept_references (
  workspace_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, concept_id, id),
  FOREIGN KEY (workspace_id, concept_id) REFERENCES concepts (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- The concepts to read for the basics of a topic, in reading order.
CREATE TABLE topic_fundamentals (
  workspace_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, topic_id, concept_id),
  FOREIGN KEY (workspace_id, topic_id) REFERENCES topics (workspace_id, id),
  FOREIGN KEY (workspace_id, concept_id) REFERENCES concepts (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX topic_fundamentals_by_concept ON topic_fundamentals (concept_id);

-- The kinds of connections between concepts, for example "is part of".
CREATE TABLE relationship_types (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  inverse_name TEXT NOT NULL,
  directed INTEGER NOT NULL,
  color TEXT NOT NULL,
  line TEXT NOT NULL,
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- Connections belong to the concepts, not to a board.
CREATE TABLE relationships (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  type_id TEXT NOT NULL,
  directed INTEGER NOT NULL,
  label TEXT NOT NULL,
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

-- Drawings of concepts and their connections that the user arranges.
CREATE TABLE boards (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  dates_set_at TEXT,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- The topics that a board is about.
CREATE TABLE board_topics (
  workspace_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, board_id, topic_id),
  FOREIGN KEY (workspace_id, board_id) REFERENCES boards (workspace_id, id),
  FOREIGN KEY (workspace_id, topic_id) REFERENCES topics (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- A board shows every connection between its concepts, except these.
CREATE TABLE board_hidden_relationships (
  workspace_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  relationship_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, board_id, relationship_id),
  FOREIGN KEY (workspace_id, board_id) REFERENCES boards (workspace_id, id),
  FOREIGN KEY (workspace_id, relationship_id) REFERENCES relationships (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- How one concept looks on one board. Deleting it never touches the concept.
CREATE TABLE board_nodes (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  width REAL NOT NULL,
  height REAL NOT NULL,
  shape TEXT NOT NULL,
  color TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, board_id) REFERENCES boards (workspace_id, id),
  FOREIGN KEY (workspace_id, concept_id) REFERENCES concepts (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX board_nodes_once_per_board ON board_nodes (workspace_id, board_id, concept_id);
CREATE INDEX board_nodes_by_concept ON board_nodes (concept_id);

-- Interview questions, and how well the user knows the answer. The answer is in its document.
CREATE TABLE questions (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  note TEXT NOT NULL,
  answer_document_id TEXT,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  confidence INTEGER,
  last_reviewed_at TEXT,
  review_count INTEGER NOT NULL,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  dates_set_at TEXT,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, answer_document_id) REFERENCES documents (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- The topics of a question. The first one gives it its color.
CREATE TABLE question_topics (
  workspace_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, question_id, topic_id),
  FOREIGN KEY (workspace_id, question_id) REFERENCES questions (workspace_id, id),
  FOREIGN KEY (workspace_id, topic_id) REFERENCES topics (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX question_topics_by_topic ON question_topics (topic_id);

-- The concepts that a question is about.
CREATE TABLE question_concepts (
  workspace_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, question_id, concept_id),
  FOREIGN KEY (workspace_id, question_id) REFERENCES questions (workspace_id, id),
  FOREIGN KEY (workspace_id, concept_id) REFERENCES concepts (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX question_concepts_by_concept ON question_concepts (concept_id);

-- The history of recalling an answer. It cannot be reconstructed, and spaced repetition will need it.
CREATE TABLE question_reviews (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  confidence INTEGER NOT NULL,
  previous_confidence INTEGER,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, question_id) REFERENCES questions (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX question_reviews_by_question ON question_reviews (question_id);

-- Filters and layouts of tables that the user has given a name. Their shape belongs to the app, so it is JSON.
CREATE TABLE saved_views (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  scope TEXT NOT NULL,
  name TEXT NOT NULL,
  filter TEXT NOT NULL,
  layout TEXT NOT NULL,
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- Every change of a record: what other computers have missed, and what the trash can bring back.
CREATE TABLE changes (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  revision INTEGER NOT NULL,             -- the batch it belongs to
  table_name TEXT NOT NULL,              -- as in the API, for example "boardNodes"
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

-- What the user has chosen in the settings. Not part of a workspace: replacing the data keeps the theme.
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

-- Browsers that are signed in, and keys for programs. Only a hash of their secret is stored.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  kind TEXT NOT NULL,                    -- browser, or key for programs
  name TEXT NOT NULL,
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
