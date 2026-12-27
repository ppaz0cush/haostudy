-- The first view of a page, which shows everything on it, becomes a view like any other: it can be renamed, changed, moved
-- and deleted. Until now it was built into the app. Only pages that have saved views get one here. On all others, the app
-- shows it as long as there is none, and saves it when the user changes it (src/domain/operations/saved-views.ts).
INSERT INTO saved_views (workspace_id, id, scope, name, filter, layout, sort_order, created_at, updated_at, revision)
SELECT w.id, 'viw_all_' || coalesce(p.subpage_id, p.scope), p.scope, 'All', t.column2,
  iif(p.subpage_id IS NULL, t.column3, t.column4), p.first - 1,
  '2026-12-27T00:00:00.000Z', '2026-12-27T00:00:00.000Z', w.revision
FROM workspaces w
JOIN (
  SELECT v.workspace_id, v.scope, s.subpage_id, min(v.sort_order) AS first
  FROM saved_views v LEFT JOIN saved_view_subpages s ON s.workspace_id = v.workspace_id AND s.view_id = v.id
  GROUP BY v.workspace_id, v.scope, s.subpage_id
) p ON p.workspace_id = w.id
JOIN (VALUES
  ('concepts',
   '{"text":"","topicIds":[],"topicMatch":"any","statuses":[],"priorities":[],"document":"any","connections":"any","archived":false,"advanced":{"combinator":"and","rules":[]}}',
   '{"sorting":[{"id":"title","desc":false}],"hiddenColumns":["description","created"],"columnOrder":[],"columnWidths":{},"groupBy":null}',
   '{"sorting":[{"id":"title","desc":false}],"hiddenColumns":["description","subpages","created"],"columnOrder":[],"columnWidths":{},"groupBy":null}'),
  ('questions',
   '{"text":"","topicIds":[],"topicMatch":"any","conceptIds":[],"conceptMatch":"any","statuses":[],"priorities":[],"confidences":[],"notReviewedForDays":null,"answer":"any","archived":false,"advanced":{"combinator":"and","rules":[]}}',
   '{"sorting":[{"id":"created","desc":true}],"hiddenColumns":["concepts","reviews","updated"],"columnOrder":[],"columnWidths":{},"groupBy":null}',
   '{"sorting":[{"id":"created","desc":true}],"hiddenColumns":["subpages","concepts","reviews","updated"],"columnOrder":[],"columnWidths":{},"groupBy":null}'),
  ('boards',
   '{"text":"","topicIds":[],"topicMatch":"any","conceptIds":[],"conceptMatch":"any","advanced":{"combinator":"and","rules":[]}}',
   '{"sorting":[{"id":"updated","desc":true}],"hiddenColumns":[],"columnOrder":[],"columnWidths":{},"groupBy":null}',
   '{"sorting":[{"id":"updated","desc":true}],"hiddenColumns":["subpages"],"columnOrder":[],"columnWidths":{},"groupBy":null}')
) t ON t.column1 = p.scope
WHERE w.status IN ('current', 'kept');

INSERT INTO saved_view_subpages (workspace_id, view_id, subpage_id, position)
SELECT workspace_id, id, substr(id, 9), 0 FROM saved_views WHERE substr(id, 1, 12) = 'viw_all_sub_';
