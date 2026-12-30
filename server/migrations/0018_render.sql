-- The pages of Render: HTML that everybody can open who has the link, see docs/decisions/0020-render.md. They belong to no workspace. Their HTML is stored like every
-- other file, under its checksum. Nothing checks here whether that is there: the version of the app before this one does not know pages, and could not tidy up its
-- files otherwise. Whoever saves a page looks before (server/render/pages.ts).
CREATE TABLE render_pages (
  id TEXT PRIMARY KEY,
  -- What stands in the address of the page.
  link TEXT NOT NULL,
  title TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;
-- Strangers ask for links as well, also for some that do not exist. With this, that costs next to nothing.
CREATE UNIQUE INDEX render_pages_by_link ON render_pages (link);
