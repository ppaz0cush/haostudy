import { currentSchemaVersion, type PurgeRequest } from '@/contract';
import { nowIso, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { SQL } from '../records/statements';
import { isCurrent, isRefusedByGuard, requireWorkspace } from '../workspaces/workspaces';
import { deletions, documentsOfDeleted, drawingsOfDeleted } from './deleted';
import { hasNoOwner, isShown, isShownNowhere, ownerlessBefore } from './ownerless';

/**
 * Deletes something in the trash for good, or everything: the records, and the texts and drawings with their versions
 * that belong to nothing else. Whatever came into the trash or was written after `until` stays, because the user has
 * not seen it, and so does what is in `keep`. Files are left to the maintenance of the server.
 */
export async function deleteForGood(
  db: D1Database,
  workspaceId: string,
  request: PurgeRequest,
  actor: string,
): Promise<void> {
  const workspace = await requireWorkspace(db, workspaceId);
  const { id, revision, head } = workspace;
  if (!isCurrent(workspace)) {
    throw new ApiError('workspace_replaced', 'All data was replaced since then');
  }
  const documents = await findDocuments(db, id, request);
  const drawings = await findDrawings(db, id, request, documents);
  const hasContent = documents.length + drawings.length > 0;
  const batch = `purge_${crypto.randomUUID()}`;
  const at = nowIso();
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE workspaces SET revision = iif(status = 'current' AND revision = ?2 AND head = ?3, ?4, NULL), head = ?5
           WHERE id = ?1`,
        )
        // Other tabs have to hear that texts and drawings are gone. For them, everything else is gone already.
        .bind(id, revision, head, ...(hasContent ? [revision + 1, batch] : [revision, head])),
      ...(hasContent
        ? ([
            ['drawings', JSON.stringify(drawings)],
            ['documents', JSON.stringify(documents)],
          ] as const)
        : []
      ).flatMap(([table, list]) => [
        db
          .prepare(
            `INSERT INTO changes (workspace_id, revision, table_name, record_id, kind, batch_id, at, actor, data_version)
             SELECT ?1, ?2, ?3, value, 'delete', ?4, ?5, ?6, ?7 FROM json_each(?8)`,
          )
          .bind(id, revision + 1, table, batch, at, actor, currentSchemaVersion(), list),
        db
          .prepare(
            `DELETE FROM content_versions WHERE workspace_id = ?1 AND table_name = ?2
             AND record_id IN (SELECT value FROM json_each(?3))`,
          )
          .bind(id, table, list),
        db
          .prepare(
            `DELETE FROM ai_changes WHERE workspace_id = ?1 AND table_name = ?2
             AND record_id IN (SELECT value FROM json_each(?3))`,
          )
          .bind(id, table, list),
        ...(table === 'drawings' ? [db.prepare(LEFT_BY_BOARDS).bind(id, list)] : []),
        db.prepare(SQL[table].remove).bind(id, list),
      ]),
      ...(request.content ? [] : forgetRecords(db, id, request)),
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    // Somebody has saved something in the meantime, which may need what was about to disappear.
    await deleteForGood(db, workspaceId, request, actor);
  }
}

/** What an earlier version of the app has left of a board that it has deleted: it does not know this table. */
const LEFT_BY_BOARDS = `DELETE FROM board_drawings WHERE workspace_id = ?1
  AND drawing_id IN (SELECT value FROM json_each(?2))
  AND NOT EXISTS (SELECT 1 FROM boards b WHERE b.workspace_id = ?1 AND b.id = board_id)`;

/** The deletions `c` that are meant. Without a step, these are all. */
const MEANT = 'c.revision <= ?2 AND (?3 IS NULL OR c.step_id = ?3)';

/** Forgets how the records were when they were deleted, all their earlier states, and what AIs have done to them. */
const forgetRecords = (
  db: D1Database,
  workspaceId: string,
  { until, step }: PurgeRequest,
): D1PreparedStatement[] => {
  const isForgotten = `(table_name, record_id) IN
    (SELECT d.table_name, d.record_id FROM (${deletions(MEANT)}) d WHERE NOT d.is_back)`;
  // The second one makes that nobody can tell any more which records are meant.
  return [
    `DELETE FROM ai_changes WHERE workspace_id = ?1 AND ${isForgotten}`,
    `UPDATE changes SET before = NULL WHERE workspace_id = ?1 AND before IS NOT NULL AND ${isForgotten}`,
  ].map((statement) => db.prepare(statement).bind(workspaceId, until, step ?? null));
};

/** The parameters 1 to 5 of the statements below. */
const parametersOf = (workspaceId: string, { until, step, content, keep }: PurgeRequest) => [
  workspaceId,
  until,
  step ?? content?.id ?? null,
  JSON.stringify(keep),
  ownerlessBefore(),
];

const MAY_BE_DELETED = `t.workspace_id = ?1 AND t.revision <= ?2 AND t.id NOT IN (SELECT value FROM json_each(?4))`;
const IS_NAMED = '(t.id = ?3 AND t.updated_at < ?5)';
const IS_LEFT_OVER = '(?3 IS NULL AND t.updated_at < ?5)';

async function findDocuments(
  db: D1Database,
  workspaceId: string,
  request: PurgeRequest,
): Promise<Id[]> {
  if (request.content?.table === 'drawings') return [];
  const condition = request.content
    ? `${IS_NAMED} AND ${hasNoOwner()}`
    : `(t.id IN (${documentsOfDeleted(MEANT)}) OR ${IS_LEFT_OVER}) AND ${hasNoOwner(`NOT (${MEANT})`)}`;
  const { results } = await db
    .prepare(`SELECT t.id FROM documents t WHERE ${MAY_BE_DELETED} AND ${condition}`)
    .bind(...parametersOf(workspaceId, request))
    .all<{ id: Id }>();
  return results.map(({ id }) => id);
}

/** Drawings that are only in these documents, belong to a board that is meant, or to nothing at all. */
async function findDrawings(
  db: D1Database,
  workspaceId: string,
  request: PurgeRequest,
  documents: readonly Id[],
): Promise<Id[]> {
  const isIn = (column: string, not = '') =>
    `${column} ${not} IN (SELECT value FROM json_each(?6))`;
  const isMeant =
    request.content?.table === 'drawings'
      ? IS_NAMED
      : `(${IS_LEFT_OVER} OR ${isShown(isIn('d.id'), isIn('v.record_id'))}
          OR t.id IN (SELECT id FROM (${drawingsOfDeleted(MEANT)})))`;
  const { results } = await db
    .prepare(
      `SELECT t.id FROM drawings t WHERE ${MAY_BE_DELETED} AND ${isMeant}
       AND ${isShownNowhere(isIn('d.id', 'NOT'), isIn('v.record_id', 'NOT'), request.content ? undefined : `NOT (${MEANT})`)}`,
    )
    .bind(...parametersOf(workspaceId, request), JSON.stringify(documents))
    .all<{ id: Id }>();
  return results.map(({ id }) => id);
}
