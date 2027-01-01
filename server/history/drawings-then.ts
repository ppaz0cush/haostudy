import type { DrawingThen } from '@/contract';
import type { Id, IsoDateTime } from '@/domain';
import { ApiError } from '../http/errors';

/** A version is kept about this often (`versions.ts`), so nobody misses what differs by less. */
const TOLERANCE = 10 * 60_000;

interface State {
  id: Id;
  revision: number;
  writtenAt: IsoDateTime;
  /** Null for how it is now. */
  replacedAt: IsoDateTime | null;
}

/**
 * How each drawing was when an earlier text was on its page: at its end, right before the next text took its place. Somebody draws for an hour after the last word, and wants that back,
 * not the empty drawing that was there when he wrote it.
 */
export async function findDrawingsThen(
  db: D1Database,
  workspaceId: string,
  documentId: Id,
  revision: number,
): Promise<DrawingThen[]> {
  const text = await db
    .prepare(
      `SELECT revision, replaced_at AS replacedAt, refers_to AS refersTo FROM content_versions
       WHERE workspace_id = ?1 AND table_name = 'documents' AND record_id = ?2 AND revision = ?3`,
    )
    .bind(workspaceId, documentId, revision)
    .first<{ revision: number; replacedAt: IsoDateTime; refersTo: string }>();
  if (!text) throw new ApiError('not_found', 'This version is no longer kept');
  const ids = (JSON.parse(text.refersTo) as Id[]).filter((id) => id.startsWith('drw_'));
  if (ids.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT v.record_id AS id, v.revision, v.written_at AS writtenAt, v.replaced_at AS replacedAt
       FROM json_each(?2) d CROSS JOIN content_versions v ON v.workspace_id = ?1 AND v.table_name = 'drawings' AND v.record_id = d.value
       UNION ALL
       SELECT t.id, t.revision, t.updated_at, NULL FROM drawings t WHERE t.workspace_id = ?1 AND t.id IN (SELECT value FROM json_each(?2))
       ORDER BY revision`,
    )
    .bind(workspaceId, JSON.stringify(ids))
    .all<State>();
  const states = Map.groupBy(results, ({ id }) => id);
  return ids.map((id) => stateAt(text, id, states.get(id) ?? []));
}

/** `states` are all that are kept, the first one first. */
function stateAt(
  text: { revision: number; replacedAt: IsoDateTime },
  id: Id,
  states: readonly State[],
): DrawingThen {
  // Without the present one, it was deleted for good, and nobody could show it.
  if (states.at(-1)?.replacedAt !== null) {
    return { id, revision: null, writtenAt: null, isExact: false };
  }
  const then =
    // What one change has replaced together belongs together, whatever the clocks of the browsers say: this is how going back to a page is taken back.
    states.find(({ replacedAt }) => replacedAt === text.replacedAt) ??
    states.findLast(
      ({ revision, writtenAt }) => revision <= text.revision || writtenAt <= text.replacedAt,
    ) ??
    states[0]!;
  const wasThere = then.revision <= text.revision || then.writtenAt <= text.replacedAt;
  const isUntilThen =
    then.replacedAt === null ||
    Date.parse(text.replacedAt) - Date.parse(then.replacedAt) < TOLERANCE;
  return {
    id,
    revision: then.replacedAt === null ? null : then.revision,
    writtenAt: then.writtenAt,
    isExact: wasThere && isUntilThen,
  };
}
