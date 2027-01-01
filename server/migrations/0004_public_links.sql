-- What everybody can open who has its link, without a password (docs/model.md, "Sharing"). What is not in here is private, for strangers as well as for the
-- app: there is no other place that says it. What a kind shows to strangers, and what ends it: server/public/kinds.ts.
CREATE TABLE public_links (
  link TEXT PRIMARY KEY,                 -- what stands in the address. Strangers ask for it, also for some that do not exist
  kind TEXT NOT NULL,                    -- "concept" or "render"
  target_id TEXT NOT NULL,               -- what it opens
  workspace_id TEXT,                     -- where that is; null for what belongs to no workspace. No reference, because nothing may keep old data from being deleted
  since TEXT NOT NULL
) STRICT, WITHOUT ROWID;

-- Whoever deletes something ends this in the same step, so it is private when it comes back from the trash or with undo. The same goes for data that is put aside.
CREATE TRIGGER public_links_end_with_concept AFTER DELETE ON concepts BEGIN
  DELETE FROM public_links WHERE link = old.id AND kind = 'concept' AND workspace_id = old.workspace_id;
END;
CREATE TRIGGER public_links_end_with_workspace AFTER UPDATE OF status ON workspaces WHEN new.status NOT LIKE '%current%' BEGIN
  DELETE FROM public_links WHERE workspace_id = new.id;
END;
CREATE TRIGGER public_links_end_with_page AFTER DELETE ON render_pages BEGIN
  DELETE FROM public_links WHERE link = old.link AND kind = 'render';
END;
CREATE TRIGGER public_links_follow_page AFTER UPDATE OF link ON render_pages WHEN new.link <> old.link BEGIN
  UPDATE public_links SET link = new.link WHERE link = old.link AND kind = 'render';
END;

-- Until now, every page of Render was public, also in the archive. New ones are private.
INSERT INTO public_links (link, kind, target_id, workspace_id, since)
SELECT link, 'render', id, NULL, created_at FROM render_pages;
