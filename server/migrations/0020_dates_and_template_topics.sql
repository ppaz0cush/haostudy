-- Views can filter by when something was edited and created. Those from before let everything through, in every workspace.
-- What a view has already is not touched.
UPDATE saved_views
SET filter = json_insert(filter, '$.updated', json('{"type":"any"}'), '$.created', json('{"type":"any"}'))
WHERE json_type(filter) = 'object';

-- What a concept is filed under when it is started with a template. Nothing checks here whether the topic and the template
-- exist: the version of the app before this one does not know this table, and could not delete a topic any more. What is
-- left over then means nothing, and is left out when templates are read.
CREATE TABLE template_topics (
  workspace_id TEXT NOT NULL,
  template_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, template_id, topic_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX template_topics_by_topic ON template_topics (topic_id);
