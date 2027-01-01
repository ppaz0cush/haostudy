import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { SPACES, type Space } from '@/domain';
import { UNUSED_LISTS } from '../../server/records/definitions.ts';
import { STATUS_IN } from '../../server/workspaces/workspaces.ts';
import { sha256Of } from '../checksum.ts';
import type { Source } from './source.ts';
import {
  MIGRATIONS_TABLE,
  NOT_COPIED_TABLES,
  quoteName,
  readTables,
  type Table,
} from './tables.ts';

export interface TableComparison {
  table: string;
  before: number;
  after: number;
  /** Rows by their primary key. */
  missing: string[];
  added: string[];
  changed: { row: string; columns: string[] }[];
}

export interface Comparison {
  /** Nothing of the first is missing or different in the second, and nothing was added to its tables. */
  isSame: boolean;
  tables: TableComparison[];
  /** Files of the first that the second does not have, or has with another content. */
  files: { checked: number; missing: string[]; damaged: string[] };
  /** What a new version adds. It is no difference in the data. */
  newTables: string[];
  newColumns: string[];
}

/** What to compare: everything as it is stored, or only the present data as the user knows it. */
export type Scope = Source['contains'];

/** Bookkeeping of one server, which starts anew when the same data is imported somewhere else. */
const BOOKKEEPING = [
  'workspaces',
  'files',
  'files_total',
  'changes',
  'content_versions',
  'ai_jobs',
  'ai_changes',
  'settings',
];
/** They belong to no workspace, so what the settings download does not have them. */
const BESIDE_WORKSPACES = ['render_pages'];
/** An old database can still have something in them that no record knows any more. */
const UNUSED = Object.values(UNUSED_LISTS).flatMap((lists) => lists.map(({ table }) => table));
const BOOKKEEPING_COLUMNS = ['workspace_id', 'revision', 'written_by'];

/** Comes after the name of a row whose place matters, because the same thing can be in several workspaces. */
const PLACE: Readonly<Record<Space, string>> = {
  main: '',
  draft: ' in Draft',
  wiki: ' in the Wiki',
  tech: ' in Tech',
  life: ' in Life',
};

/** Whose present data both have. What the settings of the main workspace download, and `data.json`, has no other. */
export const spacesIn = (...sources: readonly Pick<Source, 'contains'>[]): readonly Space[] =>
  sources.some(({ contains }) => contains === 'content') ? ['main'] : SPACES;

/**
 * Compares two databases row by row, value by value and position by position. SQLite does it, because it compares numbers
 * and texts exactly, and data that does not fit into memory is no problem either.
 */
export async function compare(before: Source, after: Source, scope: Scope): Promise<Comparison> {
  const db = new DatabaseSync(':memory:');
  try {
    db.prepare('ATTACH ? AS before').run(before.file);
    db.prepare('ATTACH ? AS after').run(after.file);
    const isCompared = ({ name }: Table) =>
      ![
        MIGRATIONS_TABLE,
        ...NOT_COPIED_TABLES,
        ...(scope === 'content' ? [...BOOKKEEPING, ...BESIDE_WORKSPACES, ...UNUSED] : []),
      ].includes(name);
    const old = readTables(before.db).filter(isCompared);
    const present = readTables(after.db).filter(isCompared);
    const newColumns: string[] = [];
    const spaces = scope === 'content' ? spacesIn(before, after) : null;
    const tables = old.map((table): TableComparison => {
      const other = present.find(({ name }) => name === table.name);
      if (!other) return tableIsGone(before.db, table.name);
      newColumns.push(
        ...other.columns
          .filter((column) => !table.columns.includes(column))
          .map((column) => `${table.name}.${column}`),
      );
      return compareTable(db, table, other, spaces);
    });
    const files = await compareFiles(before, after, spaces);
    return {
      isSame:
        tables.every((it) => it.missing.length + it.added.length + it.changed.length === 0) &&
        files.missing.length + files.damaged.length === 0,
      tables,
      files,
      newTables: present
        .map(({ name }) => name)
        .filter((name) => !old.some((table) => table.name === name)),
      newColumns,
    };
  } finally {
    db.close();
  }
}

function tableIsGone(db: DatabaseSync, table: string): TableComparison {
  const rows = Number(db.prepare(`SELECT count(*) AS n FROM ${quoteName(table)}`).get()!.n);
  return { table, before: rows, after: 0, missing: ['the whole table'], added: [], changed: [] };
}

/** The present data of these workspaces, each with its place. The ids of the workspaces are different on two servers. */
const presentIn = (spaces: readonly Space[], side: string): string =>
  spaces
    .map(
      (space) =>
        `SELECT id AS place_id, '${PLACE[space]}' AS place FROM ${side}.workspaces
         WHERE status = '${STATUS_IN[space].replace('$1', 'current')}'`,
    )
    .join(' UNION ALL ');

/** Everything as it is stored, or only what is present in some workspaces. */
function compareTable(
  db: DatabaseSync,
  table: Table,
  other: Table,
  spaces: readonly Space[] | null,
): TableComparison {
  const isContent = spaces !== null && table.columns.includes('workspace_id');
  const ignored = isContent ? BOOKKEEPING_COLUMNS : [];
  const shared = table.columns.filter(
    (column) => other.columns.includes(column) && !ignored.includes(column),
  );
  const key = table.key.filter((column) => shared.includes(column));
  const from = (side: 'before' | 'after') =>
    isContent
      ? `(SELECT * FROM ${side}.${quoteName(table.name)} JOIN (${presentIn(spaces, side)}) ON place_id = workspace_id)`
      : `${side}.${quoteName(table.name)}`;
  const matches = [...key, ...(isContent ? ['place'] : [])]
    .map((name) => `b.${quoteName(name)} IS a.${quoteName(name)}`)
    .join(' AND ');
  const rowName = (side: 'a' | 'b') =>
    key.map((name) => `${side}.${quoteName(name)}`).join(` || ' ' || `) +
    (isContent ? ` || ${side}.place` : '');
  const list = (sql: string) => db.prepare(sql).all();
  const count = (side: 'before' | 'after') =>
    Number(list(`SELECT count(*) AS n FROM ${from(side)}`)[0]!.n);
  const only = (side: 'a' | 'b') =>
    list(
      `SELECT ${rowName(side)} AS name FROM ${from(side === 'b' ? 'before' : 'after')} ${side}
       WHERE NOT EXISTS (SELECT 1 FROM ${from(side === 'b' ? 'after' : 'before')} ${side === 'b' ? 'a' : 'b'} WHERE ${matches})`,
    ).map(({ name }) => String(name));
  const rest = shared.filter((column) => !key.includes(column));
  const changed =
    rest.length === 0
      ? []
      : list(
          `SELECT ${rowName('b')} AS row_name, ${rest
            .flatMap((name, index) => [
              `b.${quoteName(name)} AS b${index}`,
              `a.${quoteName(name)} AS a${index}`,
            ])
            .join(', ')}
           FROM ${from('before')} b JOIN ${from('after')} a ON ${matches}
           WHERE ${rest.map((name) => `b.${quoteName(name)} IS NOT a.${quoteName(name)}`).join(' OR ')}`,
        );
  return {
    table: table.name,
    before: count('before'),
    after: count('after'),
    missing: only('b'),
    added: only('a'),
    changed: changed.flatMap((row) => {
      const columns = rest.filter((_, index) => {
        const [old, present] = [row[`b${index}`], row[`a${index}`]];
        return spaces ? !isSameContent(old, present) : !isDeepStrictEqual(old, present);
      });
      return columns.length === 0 ? [] : [{ row: String(row.row_name), columns }];
    }),
  };
}

/** Whether two values mean the same: an importer may write the fields of an object in another order. */
function isSameContent(before: unknown, after: unknown): boolean {
  if (isDeepStrictEqual(before, after)) return true;
  if (typeof before !== 'string' || typeof after !== 'string' || !/^[[{]/.test(before))
    return false;
  try {
    return isDeepStrictEqual(JSON.parse(before), JSON.parse(after));
  } catch {
    return false;
  }
}

const filesOf = (spaces: readonly Space[] | null): string =>
  spaces
    ? `SELECT DISTINCT sha256 FROM attachments
       JOIN (${presentIn(spaces, 'main')}) ON place_id = workspace_id ORDER BY sha256`
    : 'SELECT sha256 FROM files ORDER BY sha256';

/** Every file that the first can read. What it has lost already is a matter of its integrity. */
async function compareFiles(
  before: Source,
  after: Source,
  spaces: readonly Space[] | null,
): Promise<Comparison['files']> {
  const known = before.db.prepare(filesOf(spaces)).all() as { sha256: string }[];
  const result: Comparison['files'] = { checked: 0, missing: [], damaged: [] };
  for (const { sha256 } of known) {
    const expected = await before.readFile(sha256);
    if (!expected || sha256Of(expected) !== sha256) continue;
    result.checked++;
    const content = await after.readFile(sha256);
    if (!content) result.missing.push(sha256);
    else if (sha256Of(content) !== sha256) result.damaged.push(sha256);
  }
  return result;
}
