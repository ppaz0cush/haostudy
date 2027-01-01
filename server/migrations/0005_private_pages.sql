-- With what the user opens a page of Render that is private. The public address does not know his session, so the app gets a pass for this one page there. Only hashes are stored.
CREATE TABLE render_passes (
  token_hash TEXT PRIMARY KEY,
  page_id TEXT NOT NULL,
  session_id TEXT NOT NULL,              -- of the browser that has got it. No reference, because signing out must always work, and ends it
  kind TEXT NOT NULL,                    -- "ticket": stands in the address, for one minute and once. "pass": what the browser gets for it, for a day
  expires_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TRIGGER render_passes_end_with_page AFTER DELETE ON render_pages BEGIN
  DELETE FROM render_passes WHERE page_id = old.id;
END;
