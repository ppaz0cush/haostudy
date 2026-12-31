import type { TableName, WireRecord } from '@/contract';
import { isAboutQuestions, isNeverInWiki, type Space } from '@/domain';
import type { Env } from '../env';
import { ApiError } from '../http/errors';
import { spaceOf, STATUS_IN, type WorkspaceRow } from './workspaces';

const STATUS = /'(current|kept|importing)'/g;

interface Origin {
  /** What it is about. */
  space: Space;
  /** The database that has all workspaces. */
  whole: D1Database;
}
/** Of the databases that were made here. */
const origins = new WeakMap<D1Database, Origin>();
const originOf = (db: D1Database): Origin => origins.get(db) ?? { space: 'main', whole: db };

/**
 * The database for a request that is about this workspace, whichever one is given. Every statement of the server asks for the workspace that is `'current'`, which is
 * the main one, and gets the one of Draft or the Wiki for it here. So whatever works in the main workspace works in all of them without knowing of it, and nobody who
 * answers such a request can reach other data by accident. What has to see all of them must not name a status like that: `LIKE '%current%'`.
 */
function databaseOf(space: Space, db: D1Database): D1Database {
  const { whole } = originOf(db);
  if (space === 'main') return whole;
  const only = new Proxy(whole, {
    get(target, name) {
      if (name === 'prepare') {
        return (sql: string) => target.prepare(sql.replaceAll(STATUS, `'${STATUS_IN[space]}'`));
      }
      if (name === 'batch') {
        return (statements: D1PreparedStatement[]) => target.batch(statements);
      }
      throw new Error(`${space} does not know "${String(name)}" of the database yet`);
    },
  });
  origins.set(only, { space, whole });
  return only;
}

export const inSpace = (env: Env, space: Space): Env =>
  space === 'main' ? env : { ...env, DB: databaseOf(space, env.DB) };

/**
 * The databases of the main workspace and of Draft, whichever of them is given. Only for what both share, which is nothing but the kinds of connection
 * (`shared-kinds.ts`). Null in the Wiki, which shares nothing with anybody.
 */
export const bothWorkspaces = (db: D1Database): [main: D1Database, draft: D1Database] | null =>
  originOf(db).space === 'wiki' ? null : [databaseOf('main', db), databaseOf('draft', db)];

/** The other one of the two that share something. */
export function otherWorkspace(db: D1Database): D1Database | null {
  const [main, draft] = bothWorkspaces(db) ?? [null, null];
  return originOf(db).space === 'main' ? draft : main;
}

/** What a workspace never has, and why, for whoever wants to put it there or looks for it. */
const REFUSED: Readonly<
  Record<Space, { isRefused: typeof isNeverInWiki; because: string } | null>
> = {
  main: null,
  draft: {
    isRefused: isAboutQuestions,
    because:
      'Draft has no questions, because nothing in it is practiced. Questions belong in the main workspace',
  },
  wiki: {
    isRefused: isNeverInWiki,
    because:
      'The Wiki has no questions, boards or connections, because it is only for texts. Questions belong in the main workspace, and boards and connections there or in Draft',
  },
};

/** Why there can be nothing of this in a workspace. Null if there can. */
export const whyNever = (space: Space, table: TableName): string | null =>
  REFUSED[space]?.isRefused(table, null) ? REFUSED[space].because : null;

/** Whoever stores something in a workspace asks this first. */
export function requireSuitable(
  workspace: WorkspaceRow,
  records: readonly { table: TableName; value: WireRecord | null }[],
): void {
  const refused = REFUSED[spaceOf(workspace)];
  if (!refused || !records.some(({ table, value }) => refused.isRefused(table, value))) return;
  throw new ApiError('inconsistent', refused.because);
}
