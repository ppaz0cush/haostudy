import type { Id } from '@/domain';
import { CURRENT_WORKSPACE, isOneOf, select, type Selection } from '../shared/selection';

/** All lines between concepts that a line of these kinds joins, because two of them can say the same once they are "related to". */
export function linesBeside(kindIds: readonly Id[]): Selection {
  const isOfKind = isOneOf('r.type_id', kindIds);
  const pairs = `FROM relationships r WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND ${isOfKind.sql}`;
  return select('relationships', {
    sql: `(t.source_id, t.target_id) IN (SELECT r.source_id, r.target_id ${pairs}
          UNION SELECT r.target_id, r.source_id ${pairs})`,
    values: [...isOfKind.values, ...isOfKind.values],
  });
}
