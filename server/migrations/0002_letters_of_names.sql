-- No two concepts have the same name, and only the code can compare two (server/shared/names.ts). With this, the database finds the
-- few with as many letters, instead of reading every concept whenever a program adds or renames one. Spaces do not count.
CREATE INDEX concepts_by_letters ON concepts (
  workspace_id,
  length(replace(replace(replace(replace(replace(replace(title, char(32), ''), char(9), ''), char(10), ''), char(13), ''), char(160), ''), char(12288), ''))
);
