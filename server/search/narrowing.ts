import { withAllBelow, type Id } from '@/domain';
import { CURRENT_WORKSPACE } from '../shared/selection';
import type { SearchRequest } from './schema';

/** These topics with everything below them, because a topic stands for that as well. */
export async function readTopics(
  db: D1Database,
  { topicIds }: Pick<SearchRequest, 'topicIds'>,
): Promise<Id[] | undefined> {
  if (!topicIds) return undefined;
  const { results } = await db
    .prepare(
      `SELECT id, parent_id AS parentId FROM topics WHERE workspace_id = ${CURRENT_WORKSPACE}`,
    )
    .all<{ id: Id; parentId: Id | null }>();
  return [...withAllBelow(results, topicIds)];
}

/**
 * Which records the search looks through, in addition to their type: what `matchSearch` says in the app. `bind` makes a parameter of the statement out of a value.
 */
export function narrow(
  column: string,
  topicIds: readonly Id[] | undefined,
  bind: (value: string) => string,
): string {
  if (!topicIds) return '';
  const chosen = `SELECT value FROM json_each(${bind(JSON.stringify(topicIds))})`;
  return ` AND ${column} IN (${chosen} UNION ALL
    SELECT concept_id FROM concept_topics WHERE workspace_id = ${CURRENT_WORKSPACE} AND topic_id IN (${chosen}))`;
}
