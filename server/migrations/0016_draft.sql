-- Draft, the second workspace: docs/decisions/0018-draft.md. It is a workspace like all others, with a status of its own, so a version of the app from before
-- this neither finds nor changes it. From now on, a status is importing, current or kept, or one of these with "draft-" in front. A migration that adds
-- something to the data of the user has to name both: `status NOT LIKE '%importing'`.
CREATE UNIQUE INDEX workspaces_only_one_draft_is_current ON workspaces (status) WHERE status = 'draft-current';

-- It exists from the beginning, so that nobody has to create it, and two tabs cannot do so twice. Its id is another one in every database, because browsers
-- keep what is not saved yet by the id of the workspace.
INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at)
SELECT 'wsp_' || lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(6))),
  'draft-current', 1, 'start_draft', 1, 'start_draft', '2026-12-30T00:00:00.000Z';

-- The kinds of connection that everybody begins with. The user can change and delete them.
INSERT INTO relationship_types (workspace_id, id, name, inverse_name, directed, color, line, sort_order, created_at, updated_at, revision)
SELECT w.id, t.column1, t.column2, t.column3, t.column4, t.column5, t.column6, t.column7, '2026-12-30T00:00:00.000Z', '2026-12-30T00:00:00.000Z', 1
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
  ('rlt_contrasts-with', 'contrasts with', 'contrasts with', 0, 'pink', 'dotted', 10)
) t WHERE w.status = 'draft-current';
