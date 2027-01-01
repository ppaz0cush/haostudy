import type { TableName, WireRecord } from '@/contract';
import {
  isAboutPractice,
  isAboutQuestions,
  isNeverInWiki,
  isOnlyInNew,
  isOnlyInOld,
  type Space,
} from '@/domain';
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
 * the main one, and gets that of another workspace for it here. So whatever works in the main workspace works in all of them without knowing of it, and nobody who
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

/** Which workspace the database of a request is about. */
export const spaceIn = (db: D1Database): Space => originOf(db).space;

export const inSpace = (env: Env, space: Space): Env =>
  space === 'main' ? env : { ...env, DB: databaseOf(space, env.DB) };

/**
 * The databases of the main workspace and of Draft, whichever of them is given. Only for what both share, which is nothing but the kinds of connection
 * (`shared-kinds.ts`). Null in all others, which share nothing with anybody.
 */
export const bothWorkspaces = (db: D1Database): [main: D1Database, draft: D1Database] | null =>
  ['main', 'draft'].includes(originOf(db).space)
    ? [databaseOf('main', db), databaseOf('draft', db)]
    : null;

/** The other one of the two that share something. */
export function otherWorkspace(db: D1Database): D1Database | null {
  const [main, draft] = bothWorkspaces(db) ?? [null, null];
  return originOf(db).space === 'main' ? draft : main;
}

interface Refusal {
  isRefused: (table: string, record: object | null) => boolean;
  because: string;
}
const ONLY_IN_NEW: Refusal = {
  isRefused: isOnlyInNew,
  because: 'Only Tech and Life have folders, table views, fields and results of practice',
};
const ONLY_IN_OLD: Refusal = {
  isRefused: isOnlyInOld,
  because:
    'Tech and Life have no questions, boards, templates, views and subpages. All of it is a concept there, or belongs to one',
};

/** What a workspace never has, and why, for whoever wants to put it there or looks for it. */
const REFUSED: Readonly<Record<Space, readonly Refusal[]>> = {
  main: [ONLY_IN_NEW],
  draft: [
    {
      isRefused: isAboutQuestions,
      because:
        'Draft has no questions, because nothing in it is practiced. Questions belong in the main workspace',
    },
    ONLY_IN_NEW,
  ],
  wiki: [
    {
      isRefused: isNeverInWiki,
      because:
        'The Wiki has no questions, boards or connections, because it is only for texts. Questions belong in the main workspace, and boards and connections there or in Draft',
    },
    ONLY_IN_NEW,
  ],
  tech: [ONLY_IN_OLD],
  life: [
    ONLY_IN_OLD,
    {
      isRefused: isAboutPractice,
      because:
        'Life has no questions and no results, because nothing in it is practiced. Questions belong in Tech',
    },
  ],
};

/** Why a workspace can never have this. Without a record, the question is whether it can have anything of this kind. Null if it can. */
export const whyNever = (
  space: Space,
  table: TableName,
  record: object | null = null,
): string | null =>
  REFUSED[space].find(({ isRefused }) => isRefused(table, record))?.because ?? null;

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
