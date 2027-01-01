-- What a private page of Render remembers: what the user has ticked and written there, apart from its HTML, which never changes by that (docs/decisions/0029-private-pages-remember.md).
-- It goes when he deletes the page (server/render/pages.ts). When an AI does that, it stays, because he can take that back.
CREATE TABLE render_memory (
  page_id TEXT PRIMARY KEY,
  texts TEXT NOT NULL,                   -- JSON: names with texts. Only the script in the page knows what they mean (src/page-script)
  version INTEGER NOT NULL,              -- one more with each change, so that two computers notice each other
  updated_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;
