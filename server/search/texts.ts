import { FIRST_PORTION, note, preparePortion, TABLES, WAITING } from './waiting';

/**
 * Raise it when the texts are made or folded in another way, also when `normalizeText` changes: all of them are made again
 * then. A test notices the second case.
 */
const FORM = 3;

/**
 * Whether the log reaches back to where the texts are, for the workspace `w` with the progress `p`. The form is negative while
 * some of them are waiting. The version of the app before this one takes that for another form, and prepares all of them.
 */
const IS_KNOWN = `abs(p.form) = ${FORM} AND (
  (p.revision = w.log_revision AND p.head = w.log_head)
  OR (p.revision > w.log_revision AND EXISTS (
    SELECT 1 FROM changes c WHERE c.workspace_id = w.id AND c.revision = p.revision AND c.batch_id = p.head
  ))
)`;

/** How far the texts are. */
export interface State {
  id: string;
  isKnown: number | null;
  isBehind: number | null;
  isComplete: number | null;
}

const STATE = `SELECT w.id, ${IS_KNOWN} AS isKnown, p.revision < w.revision AS isBehind,
    p.form = ${FORM} AND p.revision = w.revision AND p.head = w.head AS isComplete
  FROM workspaces w LEFT JOIN search_progress p ON p.workspace_id = w.id
  WHERE w.status = 'current'`;

export const askForState = (db: D1Database): D1PreparedStatement => db.prepare(STATE);

const PROGRESS = 'FROM search_progress WHERE workspace_id = ?1';

/**
 * Every step looks at what is there itself, because another search can have done the same a moment ago. The main workspace and Draft both keep their texts, whichever
 * is searched. Otherwise all of them would be prepared again after each change between the two.
 */
const FORGET_UNKNOWN = `DELETE FROM search_progress WHERE workspace_id NOT IN (
    SELECT id FROM workspaces WHERE status LIKE '%current'
  ) OR (workspace_id = ?1 AND NOT EXISTS (
    SELECT 1 FROM workspaces w JOIN search_progress p ON p.workspace_id = w.id WHERE w.id = ?1 AND ${IS_KNOWN}
  ))`;

const recordsOf = (tables: string[]) =>
  tables
    .map((table) => `SELECT '${table}' AS name, id FROM ${table} WHERE workspace_id = ?1`)
    .join(' UNION ALL ');

const BEGIN_ANEW = [
  FORGET_UNKNOWN,
  // The database refuses a value that no statement asks for.
  `DELETE FROM search_texts WHERE ?1 IS NOT NULL AND workspace_id NOT IN (SELECT workspace_id FROM search_progress)`,
  // D1 refuses more than five in one union.
  note(`SELECT * FROM (${recordsOf(TABLES.slice(0, 3))}) WHERE NOT EXISTS (SELECT 1 ${PROGRESS})
    UNION ALL SELECT * FROM (${recordsOf(TABLES.slice(3))}) WHERE NOT EXISTS (SELECT 1 ${PROGRESS})`),
  `INSERT OR IGNORE INTO search_progress (workspace_id, revision, head, form)
    SELECT id, revision, head, -${FORM} FROM workspaces WHERE id = ?1`,
];

const FOLLOW_THE_LOG = [
  FORGET_UNKNOWN,
  note(`SELECT DISTINCT table_name AS name, record_id AS id FROM changes
    WHERE workspace_id = ?1 AND revision > (SELECT revision ${PROGRESS})
      AND table_name IN (${TABLES.map((table) => `'${table}'`).join(', ')})`),
  `UPDATE search_progress AS p SET revision = w.revision, head = w.head, form = -${FORM}
    FROM workspaces w WHERE w.id = ?1 AND p.workspace_id = w.id AND p.revision < w.revision`,
];

const FINISH = `UPDATE search_progress SET form = ${FORM}
  WHERE workspace_id = ?1 AND NOT EXISTS (SELECT 1 FROM search_texts WHERE ${WAITING})`;

/**
 * Prepares texts that have changed since the last search, and says whether there is nothing left to do. Whoever gets a "no"
 * has to tell it, because the search can miss something until this was called often enough.
 *
 * It asks the log of changes, as every browser does (`workspaces/delta.ts`), so nobody who writes records has to think of the
 * search. Several searches at once can do the same work twice, but not spoil it: each step looks for itself at how far the
 * texts are, and the database does the steps of one batch without anything in between.
 *
 * Whoever has asked for the state already saves a trip to the database (`known`).
 */
export async function prepareTexts(db: D1Database, known?: State): Promise<boolean> {
  const state = known ?? (await askForState(db).first<State>());
  if (!state || state.isComplete) return true;
  const run = (sql: string, ...values: unknown[]) => db.prepare(sql).bind(state.id, ...values);
  const steps = !state.isKnown ? BEGIN_ANEW : state.isBehind ? FOLLOW_THE_LOG : [];
  const read = await db.batch([...steps, ...FIRST_PORTION].map((sql) => run(sql)));
  const stored = await db.batch([
    ...preparePortion(run, read.slice(steps.length)),
    run(FINISH),
    askForState(db),
  ]);
  const [reached] = stored.at(-1)!.results as State[];
  return Boolean(reached?.isComplete);
}
