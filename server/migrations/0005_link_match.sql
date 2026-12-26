-- Saved views can also show what does not have a topic or concept, or has none at all. Until now they all meant "any of these".
UPDATE saved_views SET filter = json_set(filter, '$.topicMatch', 'any')
WHERE json_type(filter) = 'object' AND json_type(filter, '$.topicMatch') IS NULL;
UPDATE saved_views SET filter = json_set(filter, '$.conceptMatch', 'any')
WHERE scope = 'questions' AND json_type(filter) = 'object' AND json_type(filter, '$.conceptMatch') IS NULL;
