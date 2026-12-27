import { onOneLine } from '@/domain';
import { isOneOf, select, type Selection } from './selection';
import type { WorkingCopy } from './working-copy';

const COLUMNS = { concepts: 't.title', questions: 't.title', topics: 't.name' } as const;
type Titled = keyof typeof COLUMNS;

/** With accents, unlike when the user chooses from a list himself: "bán" and "bạn" are two concepts. */
export const titleKey = (title: string): string => onOneLine(title).normalize().toLowerCase();

/** The database only knows that "A" and "a" are the same letter, so it is asked for each usual way to write the others, such as "Ổ khoá". */
function spellings(title: string): string[] {
  const key = titleKey(title);
  return [onOneLine(title), key, key.charAt(0).toUpperCase() + key.slice(1), key.toUpperCase()];
}

export const withTitles = (table: Titled, titles: readonly string[]): Selection =>
  select(
    table,
    isOneOf(`${COLUMNS[table]} COLLATE NOCASE`, [...new Set(titles.flatMap(spellings))]),
  );

/** Those of these titles that more than one record has once everything is saved. */
export function repeatedTitles(copy: WorkingCopy, table: Titled, titles: readonly string[]) {
  const found = new Map(titles.map((title) => [titleKey(title), { title, ids: [] as string[] }]));
  for (const record of copy.list(table)) {
    const title = 'name' in record ? record.name : record.title;
    const isArchived = 'archivedAt' in record && record.archivedAt !== null;
    found.get(titleKey(title))?.ids.push(record.id + (isArchived ? ' (archived)' : ''));
  }
  return [...found.values()].filter(({ ids }) => ids.length > 1);
}
