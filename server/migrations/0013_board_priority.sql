-- Boards have a priority, like concepts and questions. Those from before begin with the lowest, as new ones do.
ALTER TABLE boards ADD COLUMN priority TEXT NOT NULL DEFAULT 'low';

-- Saved views of boards can filter by it. Those from before do not.
UPDATE saved_views SET filter = json_set(filter, '$.priorities', json('[]'))
WHERE scope = 'boards' AND json_type(filter) = 'object' AND json_type(filter, '$.priorities') IS NULL;
