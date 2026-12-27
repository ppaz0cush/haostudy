import type { ActivityChange } from '@/contract';
import type { Ref } from './names';

/** What the user has asked for comes before what belongs to it. */
const RANKS: Record<Ref['table'], number> = {
  boards: 0,
  concepts: 1,
  questions: 1,
  topics: 1,
  subpages: 1,
  savedViews: 1,
  templates: 1,
  relationshipTypes: 1,
  settings: 2,
  documents: 3,
  drawings: 3,
  relationships: 4,
  attempts: 4,
  boardNodes: 5,
  questionReviews: 5,
  attachments: 5,
};
export const RANK = `CASE t."table" ${Object.entries(RANKS)
  .map(([table, rank]) => `WHEN '${table}' THEN ${rank}`)
  .join(' ')} END`;

/**
 * What became of each thing from the first note of a job about it to the last one: of jobs whose ids are in ?2, in the
 * workspace ?1. What it has created and deleted itself is no concern of the user, unless he has worked on it in between.
 */
export const THINGS = `
  SELECT n.job_id AS job, n.table_name AS "table", n.record_id AS id, min(n.first_revision) AS first,
    max(n.undone = 0) AS open, max(n.undone = 1) AS done, max(n.undone = 2) AS stays,
    CASE WHEN n.table_name = 'settings' THEN 'changed'
      WHEN max(n.first_revision * 2 + (n.after IS NOT NULL)) % 2 = 1
        THEN iif(min(n.first_revision * 2 + (n.before IS NOT NULL)) % 2 = 1, 'changed', 'created')
      WHEN min(n.first_revision * 2 + (n.before IS NOT NULL)) % 2 = 1 OR count(*) > 1 THEN 'deleted' END AS did
  FROM json_each(?2) j CROSS JOIN ai_changes n INDEXED BY ai_changes_by_job
  WHERE n.workspace_id = ?1 AND n.job_id = j.value GROUP BY n.job_id, n.table_name, n.record_id`;

export type Did = ActivityChange['did'];
