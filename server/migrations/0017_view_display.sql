-- A view shows its rows as a table, or as cards in columns. Those from before are tables, in both workspaces.
UPDATE saved_views SET layout = json_set(layout, '$.display', 'table')
WHERE json_type(layout) = 'object' AND json_type(layout, '$.display') IS NULL;
