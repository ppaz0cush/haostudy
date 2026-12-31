import { deleteRelationshipType, FALLBACK_RELATIONSHIP_TYPE_ID, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { CURRENT_WORKSPACE, isOneOf, select } from '../shared/selection';
import type { Step } from '../shared/steps';

/** Their connections stay and become "related to", so everything between the same concepts is looked at. */
export const removalOfKinds = (ids: readonly Id[]): Step<void> => {
  const isOfKind = isOneOf('r.type_id', ids);
  const pairs = `FROM relationships r WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND ${isOfKind.sql}`;
  return {
    load: [
      select('relationships', {
        sql: `(t.source_id, t.target_id) IN (SELECT r.source_id, r.target_id ${pairs}
              UNION SELECT r.target_id, r.source_id ${pairs})`,
        values: [...isOfKind.values, ...isOfKind.values],
      }),
      select('boards', {
        sql: `t.id IN (SELECT h.board_id FROM board_hidden_relationships h
              WHERE h.workspace_id = t.workspace_id AND h.relationship_id IN (SELECT r.id ${pairs}))`,
        values: isOfKind.values,
      }),
    ],
    change: (copy) => {
      if (ids.includes(FALLBACK_RELATIONSHIP_TYPE_ID)) {
        throw new ApiError(
          'bad_request',
          `The kind "${FALLBACK_RELATIONSHIP_TYPE_ID}" has to exist, because connections get it when theirs is deleted`,
        );
      }
      ids.forEach((id) => deleteRelationshipType(copy, id));
    },
  };
};
