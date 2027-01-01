import { z } from '@hono/zod-openapi';
import { conceptCalled, nameKey, takeNameApart, type Concept } from '@/domain';
import { ApiError } from '../http/errors';
import { select, type Selection } from './selection';
import type { WorkingCopy } from './working-copy';

const COLUMNS = { concepts: 't.title', topics: 't.name' } as const;
type Named = keyof typeof COLUMNS;

/** The longest pattern that D1 takes, in bytes. */
const LONGEST_PATTERN = 50;

/** What the database can ask about a name: how many letters it has without spaces, and what it looks like. */
type Clue = [shortest: number, longest: number, like: string];

/**
 * The database knows neither capitals nor accents of other letters than those of English, and these can be stored in several ways. So it is asked for everything that could be this name, and
 * `nameKey` decides.
 */
function clueOf(name: string, more = 0): Clue {
  const key = nameKey(name);
  const letters = (text: string) => Array.from(text.replace(/\s/gu, ''));
  const shortest = letters(key).filter((letter) => !/\p{M}/u.test(letter)).length;
  let like = '%';
  for (const [part] of key.matchAll(/[!-~]+/g)) {
    const room = LONGEST_PATTERN - like.length - 1;
    if (room <= 0) break;
    like += `${part.slice(0, room)}%`;
  }
  return [shortest, letters(key.normalize('NFD')).length + more, like];
}

/** With "(99999)" behind the first line. */
const NUMBER = '(99999)'.length;

const inLetters = (column: string): string =>
  [32, 9, 10, 13, 160, 12288].reduce((sql, sign) => `replace(${sql}, char(${sign}), '')`, column);

interface Wanted {
  /** Also what is called like this with a number, for finding one that is free (`freeName`). */
  numbered?: boolean;
}

/** Everything that is called like one of these. Something else can be among it. */
export function withNames<K extends Named>(
  table: K,
  names: readonly string[],
  { numbered = false }: Wanted = {},
): Selection<K> {
  const clues = names.filter(nameKey).flatMap((name) => {
    if (!numbered) return [clueOf(name)];
    const { first, rest } = takeNameApart(name);
    return [clueOf(name, NUMBER), clueOf(`${first}${rest}`, NUMBER)];
  });
  const sql = `EXISTS (SELECT 1 FROM json_each(?) n
    WHERE length(${inLetters(COLUMNS[table])}) BETWEEN n.value->>0 AND n.value->>1 AND ${COLUMNS[table]} LIKE n.value->>2)`;
  return {
    ...select(table, { sql, values: [JSON.stringify(clues)] }),
    ...(!numbered && { names }),
  };
}

/**
 * No two concepts have the same name, and a program can choose another one. `own` is the one that is to get it. Whoever asks has loaded `withNames`.
 */
export function requireFreeName(
  copy: WorkingCopy,
  name: string,
  { own, place = 'body.title' }: { own?: Concept; place?: string } = {},
): void {
  const other = conceptCalled(copy.list('concepts'), name, own);
  if (!other) return;
  throw new ApiError(
    'inconsistent',
    copy.before.get('concepts', other.id)
      ? `${place}: "${other.title}" exists already, "${other.id}". No two concepts have the same name, so change that one, or choose another name`
      : `${place}: "${other.title}" is there twice in what you send. No two concepts have the same name`,
  );
}

/** What programs hear about those that got a number, because something came back and there was nobody to ask. */
export const renamedSchema = z
  .array(z.object({ id: z.string(), wanted: z.string(), title: z.string() }))
  .meta({
    description:
      'Concepts whose name another one has by now. No two have the same one, so these have a number behind it: `title` is how they are called now, and `wanted` how they were',
  });

/** Those of these names that more than one topic has once everything is saved. Nothing forbids that. */
export function repeatedTopics(copy: WorkingCopy, names: readonly string[]) {
  const found = new Map(names.map((name) => [nameKey(name), { name, ids: [] as string[] }]));
  for (const { id, name } of copy.list('topics')) found.get(nameKey(name))?.ids.push(id);
  return [...found.values()].filter(({ ids }) => ids.length > 1);
}
