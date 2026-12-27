import { nowIso } from '@/domain';
import { isUser } from '../auth/access';
import { toJsonLists } from '../records/write';
import { undoingOf, type Note, type Outline, type Remainder } from './outline';

/**
 * What has become of notes: `null` when nothing of them is left, and `later` when it is not their turn yet. For all others
 * there was nothing to do.
 */
export type Marks = Map<Note, Remainder | null | 'later'>;

/** What one request has done. */
export interface Step {
  marks: Marks;
  /** Who has done it. */
  actor: string;
  hasChanged: boolean;
  isLast: boolean;
}

/**
 * Statements that remember how far it has come. They belong to the same step as what was taken back, so whoever goes on
 * later begins at the right place.
 */
export function rememberProgress(
  db: D1Database,
  { workspace, jobId, isBringingBack }: Outline,
  { marks, actor, hasChanged, isLast }: Step,
): D1PreparedStatement[] {
  const rows = [...marks].map(([{ table, id, first }, mark]) => [
    table,
    id,
    first,
    mark === 'later' ? 0 : mark ? 2 : 1,
    mark === 'later' ? null : mark,
  ]);
  const about = (statement: string, id: string, ...values: (string | number)[]) =>
    db.prepare(statement).bind(workspace.id, id, ...values);
  // Whoever repeats it without any effect has not done it. The first attempt counts, because no change is added after it.
  const who = [nowIso(), actor, Number(hasChanged)] as const;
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
            `UPDATE ai_jobs SET brought_back_at = ?3, brought_back_by = ?4
             WHERE workspace_id = ?1 AND id = ?2 AND undone_at IS NOT NULL AND (?5 OR brought_back_at IS NULL)`,
            jobId,
            ...who,
          ),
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
            `UPDATE ai_jobs SET undone_at = ?3, undone_by = ?4, brought_back_at = NULL, brought_back_by = NULL,
               undone_by_user = max(?6, iif(brought_back_at IS NULL, undone_by_user, 0))
             WHERE workspace_id = ?1 AND id = ?2 AND (?5 OR undone_at IS NULL OR brought_back_at IS NOT NULL)`,
            jobId,
            ...who,
            Number(isUser(actor)),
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
