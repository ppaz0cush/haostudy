import type { Id } from '@/domain';
import { CURRENT_WORKSPACE } from '../shared/selection';

export interface KnownTitle {
  id: Id;
  title: string;
  isArchived: boolean;
}

/** Of all concepts. Only this much, because there can be thousands and whole records would take too long. */
export async function listTitles(db: D1Database): Promise<KnownTitle[]> {
  const { results } = await db
    .prepare(
      `SELECT t.id, t.title, t.archived_at IS NOT NULL AS archived FROM concepts t WHERE t.workspace_id = ${CURRENT_WORKSPACE}`,
    )
    .all<{ id: Id; title: string; archived: number }>();
  return results.map(({ id, title, archived }) => ({ id, title, isArchived: archived === 1 }));
}
