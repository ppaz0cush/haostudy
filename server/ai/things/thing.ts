import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { readDocument } from '../../documents/read';
import type { DocumentAnswer, Format } from '../../documents/schema';
import type { Env } from '../../env';
import { ApiError } from '../../http/errors';
import { read } from '../../shared/read';
import { withIds } from '../../shared/selection';

/** A list that belongs to something. An answer may only have room for its first items. */
interface List {
  items: readonly unknown[];
  /** How many there are, if not all of them are here. */
  total?: number;
  /** How an AI gets the others. */
  rest: string;
}

/** Everything that an AI is told about one thing, whatever it is. */
export interface Thing {
  title: string;
  /** What somebody would read. */
  text: string;
  /** Where the user finds it in the app. */
  path: string;
  /** Its fields, with the names of the API. */
  fields: Readonly<Record<string, unknown>>;
  /** What belongs to it. */
  lists?: Readonly<Record<string, List>>;
}

export type Reader = (env: Env, id: Id) => Promise<Thing>;

/** Without the `version` when no tool changes it: it is there to protect what somebody else has saved meanwhile. */
export function fieldsOf<T extends { version: string }>(record: T) {
  const { version: _, ...fields } = record;
  return fields;
}

/** Topics or subpages with their names, because an id says nothing. In their order: the first topic gives the color. */
export async function namesOf(db: D1Database, table: 'topics' | 'subpages', ids: readonly Id[]) {
  if (ids.length === 0) return [];
  const { found } = await read(db, { found: withIds(table, ids) });
  return found
    .map(({ value: { id, name } }) => ({ id, name }))
    .toSorted((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

const WITH_TEXT: ReadonlySet<TableName> = new Set([
  'concepts',
  'questions',
  'attempts',
  'templates',
  'practiceResults',
]);
export const hasText = (table: TableName): boolean => WITH_TEXT.has(table);

/** Null when nobody has written anything yet. */
export async function documentOf(
  db: D1Database,
  id: Id,
  format: Format,
): Promise<DocumentAnswer | null> {
  try {
    return await readDocument(db, id, format);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'not_found') return null;
    throw error;
  }
}

/** The text of a concept changes on its own, so it has a version of its own. */
export const textVersionOf = (document: { version: string } | null | undefined) =>
  document && { textVersion: document.version };

export const markdownOf = async (db: D1Database, id: Id): Promise<string> =>
  (await documentOf(db, id, 'markdown'))?.markdown ?? '';

export const paragraphs = (...texts: readonly (string | null | undefined)[]): string =>
  texts.filter((text) => text?.trim()).join('\n\n');

/** A heading and what belongs below it, or nothing when that is nothing. */
export const listed = (title: string, lines: readonly string[]): string =>
  lines.length > 0 ? [title, ...lines.map((line) => `- ${line}`)].join('\n') : '';
