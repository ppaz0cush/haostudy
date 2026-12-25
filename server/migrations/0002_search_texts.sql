-- For the search only: every text in the form in which it is searched, without capital letters and accents. Doing that anew
-- for each search took seconds. Everything in both tables is derived, so nothing is lost with them.
--
-- The search itself keeps them up to date (server/search/texts.ts). There are no references to other tables, because the
-- version of the app before this one deletes workspaces without knowing about these rows.
CREATE TABLE search_texts (
  workspace_id TEXT NOT NULL,
  table_name TEXT NOT NULL,              -- as in "changes", for example "concepts" or "documents"
  record_id TEXT NOT NULL,
  title TEXT NOT NULL,                   -- empty for documents and drawings
  is_archived INTEGER NOT NULL,
  document_id TEXT,                      -- where the text of a concept or question is
  drawing_ids TEXT,                      -- JSON, only for documents that show drawings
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
