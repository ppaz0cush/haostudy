-- What a text can start with, such as the headings of a design problem. The text of a template is an ordinary document, so
-- it has the same editor, history and trash as all others.
CREATE TABLE templates (
  workspace_id TEXT NOT NULL REFERENCES workspaces (id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  document_id TEXT,                      -- null as long as nothing was written in it
  sort_order REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, document_id) REFERENCES documents (workspace_id, id)
) STRICT, WITHOUT ROWID;

-- Four to begin with, for all data that is complete. An import that is still running brings its own. They are the same as in
-- src/domain/starting-templates.ts, which new data and old backups get. The log does not mention them: every browser
-- loads everything again anyway, because the version of the data format was raised with this.
INSERT INTO documents (workspace_id, id, format, format_version, blocks, plain_text, written_by, created_at, updated_at, revision)
SELECT w.id, t.column1, 'blocks', 1, t.column2, t.column3, 'browser', '2026-12-26T00:00:00.000Z', '2026-12-26T00:00:00.000Z', w.revision
FROM workspaces w CROSS JOIN (VALUES
  ('doc_tpl_design',
   '[{"id":"tpl_design_0_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Functional requirements","styles":{}}],"children":[]},{"id":"tpl_design_0_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_design_1_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Non-functional requirements","styles":{}}],"children":[]},{"id":"tpl_design_1_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_design_2_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Core entities","styles":{}}],"children":[]},{"id":"tpl_design_2_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_design_3_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"API","styles":{}}],"children":[]},{"id":"tpl_design_3_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_design_4_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"High-level design","styles":{}}],"children":[]},{"id":"tpl_design_4_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_design_5_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Deep dives","styles":{}}],"children":[]},{"id":"tpl_design_5_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_design_6_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"What I would say in two minutes","styles":{}}],"children":[]},{"id":"tpl_design_6_text","type":"paragraph","props":{},"content":[],"children":[]}]',
   'Functional requirements
Non-functional requirements
Core entities
API
High-level design
Deep dives
What I would say in two minutes'),
  ('doc_tpl_pattern',
   '[{"id":"tpl_pattern_0_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"The core problem","styles":{}}],"children":[]},{"id":"tpl_pattern_0_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_pattern_1_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"How to recognize it in an interview","styles":{}}],"children":[]},{"id":"tpl_pattern_1_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_pattern_2_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"The standard solution","styles":{}}],"children":[]},{"id":"tpl_pattern_2_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_pattern_3_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Options, and when to choose each","styles":{}}],"children":[]},{"id":"tpl_pattern_3_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_pattern_4_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"What changes from problem to problem","styles":{}}],"children":[]},{"id":"tpl_pattern_4_text","type":"paragraph","props":{},"content":[],"children":[]}]',
   'The core problem
How to recognize it in an interview
The standard solution
Options, and when to choose each
What changes from problem to problem'),
  ('doc_tpl_coding',
   '[{"id":"tpl_coding_0_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"What is asked","styles":{}}],"children":[]},{"id":"tpl_coding_0_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_coding_1_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"The idea","styles":{}}],"children":[]},{"id":"tpl_coding_1_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_coding_2_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"The code","styles":{}}],"children":[]},{"id":"tpl_coding_2_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_coding_3_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Time and space","styles":{}}],"children":[]},{"id":"tpl_coding_3_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_coding_4_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Mistakes I made","styles":{}}],"children":[]},{"id":"tpl_coding_4_text","type":"paragraph","props":{},"content":[],"children":[]}]',
   'What is asked
The idea
The code
Time and space
Mistakes I made'),
  ('doc_tpl_story',
   '[{"id":"tpl_story_0_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Situation","styles":{}}],"children":[]},{"id":"tpl_story_0_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_story_1_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Task","styles":{}}],"children":[]},{"id":"tpl_story_1_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_story_2_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Action","styles":{}}],"children":[]},{"id":"tpl_story_2_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_story_3_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"Result","styles":{}}],"children":[]},{"id":"tpl_story_3_text","type":"paragraph","props":{},"content":[],"children":[]},{"id":"tpl_story_4_heading","type":"heading","props":{"level":2},"content":[{"type":"text","text":"What I learned","styles":{}}],"children":[]},{"id":"tpl_story_4_text","type":"paragraph","props":{},"content":[],"children":[]}]',
   'Situation
Task
Action
Result
What I learned')
) t WHERE w.status IN ('current', 'kept');

INSERT INTO templates (workspace_id, id, name, document_id, sort_order, created_at, updated_at, revision)
SELECT w.id, t.column1, t.column2, 'doc_' || t.column1, t.column3, '2026-12-26T00:00:00.000Z', '2026-12-26T00:00:00.000Z', w.revision
FROM workspaces w CROSS JOIN (VALUES
  ('tpl_design', 'Design problem', 0),
  ('tpl_pattern', 'Pattern', 1),
  ('tpl_coding', 'Coding problem', 2),
  ('tpl_story', 'Story', 3)
) t WHERE w.status IN ('current', 'kept');
