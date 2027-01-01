import { CURRENT_WORKSPACE } from '../shared/selection';
import { IS_IN_LOG } from '../workspaces/delta';
import { conceptsIn, drawingsIn } from './links';

/** Raise it when something else is taken for a use (`links.ts`): all of them are found anew then. */
const FORM = 2;

const PROGRESS = `FROM uses_progress WHERE workspace_id = ${CURRENT_WORKSPACE}`;

/** Workspaces that are gone or put aside, and the present one when the log does not say what has happened since. */
const TO_FORGET = `SELECT p.workspace_id FROM uses_progress p LEFT JOIN workspaces w ON w.id = p.workspace_id
  WHERE w.status IS NULL OR w.status NOT LIKE '%current%'
    OR (w.status = 'current' AND NOT (p.form = ${FORM} AND ${IS_IN_LOG}))`;

/** What was stored since, or everything when nobody has looked yet. In this order, because otherwise all of them would be read each time, only to find that somebody has. */
const changed = (table: 'documents' | 'drawings') => `
  SELECT t.id FROM (SELECT 1 WHERE NOT EXISTS (SELECT 1 ${PROGRESS})) CROSS JOIN ${table} t WHERE t.workspace_id = ${CURRENT_WORKSPACE}
  UNION ALL
  SELECT DISTINCT record_id FROM changes WHERE workspace_id = ${CURRENT_WORKSPACE}
    AND revision > (SELECT revision ${PROGRESS}) AND table_name = '${table}'`;

/** Most changes of a text change no link, and then no row is written: that is what the free plan has least of. */
const store = (found: string) => `
  INSERT INTO uses (workspace_id, table_name, record_id, concept_ids, drawing_ids, format) ${found}
  ON CONFLICT DO UPDATE SET concept_ids = excluded.concept_ids, drawing_ids = excluded.drawing_ids, format = excluded.format
  WHERE uses.concept_ids <> excluded.concept_ids OR uses.drawing_ids <> excluded.drawing_ids OR uses.format IS NOT excluded.format`;

const STEPS = [
  `DELETE FROM uses WHERE workspace_id IN (${TO_FORGET})`,
  `DELETE FROM uses_progress WHERE workspace_id IN (${TO_FORGET})`,
  // Most texts have none of these, and no row. One that had something keeps its row.
  store(`
    SELECT d.workspace_id, 'documents', d.id, ${conceptsIn('d.blocks', 'href')}, ${drawingsIn('d.blocks')}, NULL
    FROM (${changed('documents')}) c CROSS JOIN documents d ON d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = c.id
    WHERE instr(d.blocks, '"href":"') + instr(d.blocks, '"note":"') + instr(d.blocks, '"drawingId":"') > 0
      OR EXISTS (SELECT 1 FROM uses u WHERE u.workspace_id = d.workspace_id AND u.table_name = 'documents' AND u.record_id = d.id)`),
  // A version between which and others nobody has chosen yet counts as well: in doubt, a concept is used.
  store(`
    SELECT d.workspace_id, 'drawings', d.id, ${conceptsIn('(d.content || d.conflicts)', 'link')}, '[]', coalesce(d.content ->> '$.format', '')
    FROM (${changed('drawings')}) c CROSS JOIN drawings d ON d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = c.id
    WHERE true`),
  ...['documents', 'drawings'].map(
    (
      table,
    ) => `DELETE FROM uses WHERE workspace_id = ${CURRENT_WORKSPACE} AND table_name = '${table}' AND record_id IN (
      SELECT record_id FROM changes WHERE workspace_id = ${CURRENT_WORKSPACE} AND revision > (SELECT revision ${PROGRESS})
        AND table_name = '${table}' AND kind = 'delete'
    ) AND NOT EXISTS (SELECT 1 FROM ${table} t WHERE t.workspace_id = uses.workspace_id AND t.id = uses.record_id)`,
  ),
  `INSERT INTO uses_progress (workspace_id, revision, head, form)
    SELECT id, revision, head, ${FORM} FROM workspaces WHERE status = 'current'
    ON CONFLICT DO UPDATE SET revision = excluded.revision, head = excluded.head WHERE uses_progress.revision < excluded.revision`,
];

/**
 * What has to stand in front of everything that reads `uses`, in the same batch. Then nothing waits, and nobody who stores something has to think of it: like the search
 * (`search/texts.ts`), it asks the log what has changed. It needs no portions as the search does, because all of it is done by the database, and the request computes nothing.
 */
export const bringUpToDate = (db: D1Database): D1PreparedStatement[] =>
  STEPS.map((sql) => db.prepare(sql));
