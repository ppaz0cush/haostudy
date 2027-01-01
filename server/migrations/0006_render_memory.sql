-- What a private page of Render remembers: what the user has ticked and written there, apart from its HTML, which never changes by that (docs/decisions/0029-private-pages-remember.md).
CREATE TABLE render_memory (
  page_id TEXT PRIMARY KEY,
  texts TEXT NOT NULL,                   -- JSON: names with texts. Only the script in the page knows what they mean (src/page-script)
  version INTEGER NOT NULL,              -- one more with each change, so that two computers notice each other
  updated_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TRIGGER render_memory_ends_with_page AFTER DELETE ON render_pages BEGIN
  DELETE FROM render_memory WHERE page_id = old.id;
END;
