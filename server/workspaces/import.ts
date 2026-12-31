import type { TableName, WireRecord } from '@/contract';
import { ApiError } from '../http/errors';
import { pack, putLists, putRecords } from '../records/write';
import { requireSuitable } from './spaces';
import { isRefusedByGuard, requireWorkspace } from './workspaces';

/**
 * Fills a workspace that is not in use yet. It is no change that others have to know about, so it is not logged.
 * Topics and concepts refer to each other, therefore all records come first and their lists afterwards.
 */
export async function importRecords(
  db: D1Database,
  workspaceId: string,
  table: TableName,
  part: 'records' | 'lists',
  records: readonly WireRecord[],
  actor: string,
): Promise<void> {
  const workspace = await requireWorkspace(db, workspaceId);
  requireSuitable(
    workspace,
    records.map((value) => ({ table, value })),
  );
  const target = { db, workspaceId, revision: workspace.revision, actor };
  const put = part === 'records' ? putRecords : putLists;
  const statements = put(target, table, pack(table, records));
  try {
    await db.batch([
      // Another tab can activate it at any moment. What the user changes from then on must not be overwritten.
      db
        .prepare("UPDATE workspaces SET head = iif(status = 'importing', head, NULL) WHERE id = ?1")
        .bind(workspaceId),
      ...statements,
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    throw new ApiError('forbidden', 'Data can only be imported into a new workspace');
  }
}
