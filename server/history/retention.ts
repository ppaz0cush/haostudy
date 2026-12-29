import { COLLECTION_NAMES } from '@/domain';
import { forgetOldAnswers } from '../shared/remembered-answers';
import type { WorkspaceRow } from '../workspaces/workspaces';
import { isPresent } from './deleted';

const DAY = 24 * 60 * 60_000;
/** How long the log has every single change. Clients that were away for longer load everything again. */
const LOG_KEPT_FOR = 90 * DAY;

/** How long everything that an AI has done can be taken back. */
export const NOTES_KEPT_FOR = 365 * DAY;

/** When something has happened to the job `j` for the last time. */
export const LATEST_OF_JOB = `max(j.changed_at, coalesce(j.undone_at, ''), coalesce(j.brought_back_at, ''))`;

const names = (tables: readonly string[]) => tables.map((name) => `'${name}'`).join(', ');

/**
 * Once a day, thins out changes that are older than that. What stays: the trash, edits that were overruled, how
 * concepts and questions were before the last change of each month, and how anything was before a program changed it.
 * Of what AIs did more than a year ago, only that they did it.
 *
 * Whoever looks for changes of a record names the index. Otherwise SQLite walks through all later changes for each of them, and a year of
 * work would use up what D1 may read in a day (`shared/rows.test.ts`).
 */
export function tidyUp(
  db: D1Database,
  { id, tidied_at }: Pick<WorkspaceRow, 'id' | 'tidied_at'>,
): D1PreparedStatement[] {
  const now = Date.now();
  if (tidied_at && now - Date.parse(tidied_at) < DAY) return [];
  const limit = new Date(now - LOG_KEPT_FOR).toISOString();
  const latestOld = (column: string, condition = 'true') =>
    `(SELECT ${column} FROM changes WHERE workspace_id = ?1 AND at < ?2 AND ${condition} ORDER BY revision DESC LIMIT 1)`;
  // The start only moves forward: it may be later than that on purpose (LOAD_AGAIN in `workspaces/delta.ts`).
  const start = (column: string, otherwise: string) =>
    `coalesce(${latestOld(column, 'revision > log_revision')}, ${otherwise})`;
  return [
    forgetOldAnswers(db),
    db
      .prepare(
        `UPDATE workspaces SET log_revision = ${start('revision', 'log_revision')}, log_head = ${start('batch_id', 'log_head')}, tidied_at = ?3
         WHERE id = ?1`,
      )
      .bind(id, limit, new Date(now).toISOString()),
    db
      .prepare(
        `DELETE FROM changes AS c WHERE c.workspace_id = ?1 AND c.revision <= ${latestOld('revision')}
         AND (c.before IS NULL
           OR c.table_name NOT IN (${names(COLLECTION_NAMES)})
           OR (c.kind = 'update' AND c.step_id IS NULL AND c.actor NOT LIKE 'key: %' AND c.actor NOT LIKE 'AI: %' AND (
             c.table_name NOT IN ('concepts', 'questions')
             OR EXISTS (SELECT 1 FROM changes later INDEXED BY changes_by_record
               WHERE later.workspace_id = c.workspace_id AND later.table_name = c.table_name AND later.record_id = c.record_id
               AND later.revision > c.revision AND later.kind = 'update' AND later.before IS NOT NULL
               AND substr(later.at, 1, 7) = substr(c.at, 1, 7)))))`,
      )
      .bind(id, limit),
    db
      .prepare(
        `DELETE FROM ai_changes WHERE workspace_id = ?1 AND job_id IN
           (SELECT j.id || kind.value FROM ai_jobs j CROSS JOIN json_each('["", "/undo"]') kind
            WHERE j.workspace_id = ?1 AND ${LATEST_OF_JOB} < ?2)`,
      )
      .bind(id, new Date(now - NOTES_KEPT_FOR).toISOString()),
    // What was deleted for good by a version that did not know the notes yet. Undoing would bring it back.
    db
      .prepare(
        `DELETE FROM ai_changes AS n WHERE n.workspace_id = ?1 AND NOT ${isPresent('n')}
         AND NOT EXISTS (SELECT 1 FROM changes c INDEXED BY changes_deletions WHERE c.workspace_id = ?1 AND c.table_name = n.table_name
           AND c.record_id = n.record_id AND c.kind = 'delete' AND c.before IS NOT NULL)`,
      )
      .bind(id),
    // Nothing came of these: the change was refused, or everything in it was deleted for good.
    db
      .prepare(
        `DELETE FROM ai_jobs AS j WHERE j.workspace_id = ?1 AND j.changed_at BETWEEN ?2 AND ?3
         AND NOT EXISTS (SELECT 1 FROM ai_changes n WHERE n.workspace_id = ?1 AND n.job_id = j.id)`,
      )
      .bind(id, new Date(now - NOTES_KEPT_FOR).toISOString(), new Date(now - DAY).toISOString()),
  ];
}
