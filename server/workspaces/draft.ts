import type { TableName, WireRecord } from '@/contract';
import { isAboutQuestions } from '@/domain';
import type { Env } from '../env';
import { ApiError } from '../http/errors';
import { isOfDraft, type WorkspaceRow } from './workspaces';

/**
 * What a workspace can be. Those of Draft have the same names with "draft-" in front, so there can be one current workspace of each kind, and a version of the app
 * from before Draft neither finds nor changes them.
 */
const STATUS = /'(current|kept|importing)'/g;

/**
 * The database for a request that is about Draft. Every statement of the server asks for the workspace that is `'current'`, and this one gets the one of Draft for
 * it. So whatever works in the main workspace works in Draft without knowing of it, and nobody who answers such a request can reach the other data by accident.
 * What has to see both must not name a status like that: `LIKE '%current'`.
 */
function draftOf(db: D1Database): D1Database {
  const draft = new Proxy(db, {
    get(target, name) {
      if (name === 'prepare') {
        return (sql: string) => target.prepare(sql.replaceAll(STATUS, "'draft-$1'"));
      }
      if (name === 'batch') {
        return (statements: D1PreparedStatement[]) => target.batch(statements);
      }
      throw new Error(`Draft does not know "${String(name)}" of the database yet`);
    },
  });
  mainOf.set(draft, db);
  return draft;
}

/** Leads from the database of Draft back to that of the main workspace. */
const mainOf = new WeakMap<D1Database, D1Database>();

/**
 * The database in which `'current'` means the other workspace than in this one. Only for what both share, which is nothing but the kinds of connection
 * (`shared-kinds.ts`).
 */
export const otherWorkspace = (db: D1Database): D1Database => mainOf.get(db) ?? draftOf(db);

/** The databases of the main workspace and of Draft, whichever of them is given. */
export function bothWorkspaces(db: D1Database): [main: D1Database, draft: D1Database] {
  const main = mainOf.get(db);
  return main ? [main, db] : [db, draftOf(db)];
}

export const inDraft = (env: Env): Env => ({ ...env, DB: draftOf(env.DB) });

/** Whoever stores something in a workspace asks this first. */
export function requireSuitable(
  workspace: WorkspaceRow,
  records: readonly { table: TableName; value: WireRecord | null }[],
): void {
  if (!isOfDraft(workspace)) return;
  if (!records.some(({ table, value }) => isAboutQuestions(table, value))) return;
  throw new ApiError(
    'inconsistent',
    'Draft has no questions, because nothing in it is practiced. Questions belong in the main workspace',
  );
}
