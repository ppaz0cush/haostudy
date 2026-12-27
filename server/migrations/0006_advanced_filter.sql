-- Saved views have an advanced filter: conditions that are joined by "and" or "or". Those from before have none.
UPDATE saved_views SET filter = json_set(filter, '$.advanced', json('{"combinator":"and","rules":[]}'))
WHERE json_type(filter) = 'object' AND json_type(filter, '$.advanced') IS NULL;
