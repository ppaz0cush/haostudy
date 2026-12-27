import { nowIso } from '@/domain';
import { toJsonLists } from '../records/write';
import { undoingOf, type Note, type Outline, type Remainder } from './outline';

/**
 * What has become of notes: `null` when nothing of them is left, and `later` when it is not their turn yet. For all others
 * there was nothing to do.
 */
export type Marks = Map<Note, Remainder | null | 'later'>;

/**
 * Statements that remember how far it has come. They belong to the same step as what was taken back, so whoever goes on
 * later begins at the right place.
 */
export function rememberProgress(
  db: D1Database,
  { workspace, jobId, isBringingBack }: Outline,
  marks: Marks,
  isLast: boolean,
): D1PreparedStatement[] {
  const rows = [...marks].map(([{ table, id, first }, mark]) => [
    table,
    id,
    first,
    mark === 'later' ? 0 : mark ? 2 : 1,
    mark === 'later' ? null : mark,
  ]);
  const about = (statement: string, id: string) => db.prepare(statement).bind(workspace.id, id);
  return [
    // Why something has stayed is needed for the next attempt as well.
    ...toJsonLists(rows).map((list) =>
      about(
        // The first condition makes it look up each note, where it would otherwise read all notes for each of them.
        `UPDATE ai_changes SET undone = r.value->>3, stayed = iif(r.value->>3 = 0, stayed, r.value->>4)
         FROM json_each(?2) r WHERE workspace_id = iif(r.key IS NULL, NULL, ?1)
         AND table_name = r.value->>0 AND record_id = r.value->>1 AND first_revision = r.value->>2`,
        list,
      ),
    ),
    ...(isBringingBack
      ? [
          about(
            `UPDATE ai_changes INDEXED BY ai_changes_by_job SET undone = 0, stayed = NULL
             WHERE workspace_id = ?1 AND job_id = ?2 AND undone <> 0`,
            jobId,
          ),
          ...(isLast
            ? [
                about(
                  `DELETE FROM ai_changes INDEXED BY ai_changes_by_job
                   WHERE workspace_id = ?1 AND job_id = ?2`,
                  undoingOf(jobId),
                ),
              ]
            : []),
        ]
      : [
          about(
            `UPDATE ai_jobs SET undone_at = coalesce(undone_at, '${nowIso()}') WHERE workspace_id = ?1 AND id = ?2`,
            jobId,
          ),
          ...(isLast
            ? [
                about(
                  `UPDATE ai_changes INDEXED BY ai_changes_by_job SET undone = 1, stayed = NULL
                   WHERE workspace_id = ?1 AND job_id = ?2 AND undone = 0`,
                  jobId,
                ),
              ]
            : []),
        ]),
  ];
}
