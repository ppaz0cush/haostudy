-- The Wiki, the third workspace: docs/decisions/0022-wiki-and-diagrams.md. As with Draft (0016_draft.sql), a status of its own keeps it apart. The word comes last, as
-- in "current-wiki", because the version of the app from before takes the first workspace whose status ends with "current" and does not begin with "draft-" for the
-- main one. From now on, a migration that changes the data of the user in every workspace says `status NOT LIKE '%importing%'`.
CREATE UNIQUE INDEX workspaces_only_one_wiki_is_current ON workspaces (status) WHERE status = 'current-wiki';

-- It has no kinds of connection, because there are no connections in it. For the rest, see 0016_draft.sql.
INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at)
SELECT 'wsp_' || lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(6))),
  'current-wiki', 1, 'start_wiki', 1, 'start_wiki', '2026-12-31T00:00:00.000Z';
