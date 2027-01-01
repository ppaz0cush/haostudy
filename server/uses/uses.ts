import type { Position } from '@/contract';
import { CURRENT_WORKSPACE } from '../shared/selection';
import { IS_IN_LOG } from '../workspaces/delta';
import { bringUpToDate } from './table';

/** Whether the log says what has happened since the position in ?1 and ?2. */
const IS_KNOWN = `EXISTS (SELECT 1 FROM workspaces w CROSS JOIN (SELECT ?1 AS revision, ?2 AS head) p
  WHERE w.status = 'current' AND ${IS_IN_LOG})`;

const lead = (table: string, id: string) => `json_object(
  'table', ${table}, 'id', ${id}, 'conceptIds', json(coalesce(u.concept_ids, '[]')), 'drawingIds', json(coalesce(u.drawing_ids, '[]')), 'format', u.format
) AS lead`;

const POSITION = `SELECT revision, head, ${IS_KNOWN} AS isKnown FROM workspaces WHERE status = 'current'`;

const ALL = `SELECT ${lead('u.table_name', 'u.record_id')} FROM uses u
  WHERE u.workspace_id = ${CURRENT_WORKSPACE} AND NOT ${IS_KNOWN}
    AND (u.table_name = 'drawings' OR u.concept_ids <> '[]' OR u.drawing_ids <> '[]')`;

/** Also what leads nowhere any more, because whoever asks has to hear that. */
const NEWS = `SELECT ${lead('c.table_name', 'c.record_id')} FROM (
    SELECT DISTINCT table_name, record_id FROM changes
    WHERE workspace_id = ${CURRENT_WORKSPACE} AND revision > ?1 AND table_name IN ('documents', 'drawings')
  ) c LEFT JOIN uses u ON u.workspace_id = ${CURRENT_WORKSPACE} AND u.table_name = c.table_name AND u.record_id = c.record_id
  WHERE ${IS_KNOWN}`;

/**
 * What the texts and drawings lead to, as JSON (`Leads`): all of them, or those that were stored since a position that is part of the history. The app counts from that
 * (`src/data/uses.ts`). Counting here would read all of them again after every change, and a day has 5 million rows.
 */
export async function readLeads(db: D1Database, since: Position | null): Promise<string> {
  const steps = bringUpToDate(db);
  const results = await db.batch([
    ...steps,
    ...[POSITION, ALL, NEWS].map((sql) =>
      db.prepare(sql).bind(since?.revision ?? 0, since?.head ?? ''),
    ),
  ]);
  const [position, ...found] = results.slice(steps.length);
  const { isKnown, ...now } = position!.results[0] as Position & { isKnown: number };
  const leads = found.flatMap(({ results: rows }) =>
    (rows as { lead: string }[]).map((it) => it.lead),
  );
  return `${JSON.stringify({ ...now, isAll: !isKnown }).slice(0, -1)},"leads":[${leads.join(',')}]}`;
}
