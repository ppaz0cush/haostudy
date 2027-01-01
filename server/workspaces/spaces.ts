import type { TableName, WireRecord } from '@/contract';
import { FIRST_SPACE, isAboutPractice, type Space } from '@/domain';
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
const originOf = (db: D1Database): Origin => origins.get(db) ?? { space: FIRST_SPACE, whole: db };

/**
 * The database for a request that is about this workspace, whichever one is given. Every statement of the server asks for the workspace that is `'current'`, which is
 * that of Tech, and gets that of Life for it here. So whatever works in one workspace works in both without knowing of it, and nobody who
 * answers such a request can reach other data by accident. What has to see all of them must not name a status like that: `LIKE '%current%'`.
 */
export function databaseOf(space: Space, db: D1Database): D1Database {
  const { whole } = originOf(db);
  if (space === FIRST_SPACE) return whole;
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

/** Which workspace the database of a request is about. */
export const spaceIn = (db: D1Database): Space => originOf(db).space;

/** Only for what both share, which is nothing but the kinds of line (`shared-kinds.ts`). */
export const otherSpace = (space: Space): Space => (space === 'tech' ? 'life' : 'tech');

export const inSpace = (env: Env, space: Space): Env =>
  space === FIRST_SPACE ? env : { ...env, DB: databaseOf(space, env.DB) };

/** What a workspace never has, and why, for whoever wants to put it there or looks for it. */
const REFUSED: Readonly<
  Record<
    Space,
    { isRefused: (table: string, record: object | null) => boolean; because: string } | null
  >
> = {
  tech: null,
  life: {
    isRefused: isAboutPractice,
    because:
      'Life has no questions and no results, because nothing in it is practiced. Questions belong in Tech',
  },
};

/** Why a workspace can never have this. Without a record, the question is whether it can have anything of this kind. Null if it can. */
export const whyNever = (
  space: Space,
  table: TableName,
  record: object | null = null,
): string | null => {
  const refused = REFUSED[space];
  return refused?.isRefused(table, record) ? refused.because : null;
};

/** Whoever stores something in a workspace asks this first. */
export function requireSuitable(
  workspace: WorkspaceRow,
  records: readonly { table: TableName; value: WireRecord | null }[],
): void {
  const space = spaceOf(workspace);
  for (const { table, value } of records) {
    const why = whyNever(space, table, value);
    if (why) throw new ApiError('inconsistent', why);
  }
}
