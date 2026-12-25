import type { TableName, WireRecord } from '@/contract';
import { ApiError } from '../http/errors';
import { pack, putLists, putRecords } from '../records/write';
import { requireWorkspace } from './workspaces';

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
  const { status, revision } = await requireWorkspace(db, workspaceId);
  if (status !== 'importing') {
    throw new ApiError('forbidden', 'Data can only be imported into a new workspace');
  }
  const target = { db, workspaceId, revision, actor };
  const put = part === 'records' ? putRecords : putLists;
  const statements = put(target, table, pack(table, records));
  if (statements.length > 0) await db.batch(statements);
}
