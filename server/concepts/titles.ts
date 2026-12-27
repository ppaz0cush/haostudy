import type { Id, IsoDateTime } from '@/domain';
import { CURRENT_WORKSPACE } from '../shared/selection';

export interface KnownTitle {
  id: Id;
  title: string;
  archivedAt: IsoDateTime | null;
}

/** Of all concepts. Only this much, because there can be thousands and whole records would take too long. */
export async function listTitles(db: D1Database): Promise<KnownTitle[]> {
  const { results } = await db
    .prepare(
      `SELECT t.id, t.title, t.archived_at AS archivedAt FROM concepts t WHERE t.workspace_id = ${CURRENT_WORKSPACE}`,
    )
    .all<KnownTitle>();
  return results;
}
