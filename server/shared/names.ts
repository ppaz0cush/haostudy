import { z } from '@hono/zod-openapi';
import { conceptCalled, isSameName, nameKey, takeNameApart, type Concept } from '@/domain';
import { ApiError } from '../http/errors';
import { CURRENT_WORKSPACE, isOneOf, select, type Selection } from './selection';
import type { WorkingCopy } from './working-copy';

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
  // “İ” is an “i” with a dot above it then, and the database does not take it for one.
  for (const [part] of key.matchAll(/[!-~]+(?!\p{M})/gu)) {
    const room = LONGEST_PATTERN - like.length - 1;
    if (room <= 0) break;
    like += `${part.slice(0, room)}%`;
  }
  // There are spaces that it takes for letters.
  const spaces = key.match(/\s/gu)?.length ?? 0;
  return [shortest, letters(key.normalize('NFD')).length + spaces + more, like];
}

/** With "(99999)" behind the first line. */
const NUMBER = '(99999)'.length;

/** How many letters a name has. Exactly as in the index `concepts_by_letters`, which would not be used otherwise. */
const lettersIn = (name: string) =>
  `length(${[32, 9, 10, 13, 160, 12288].reduce((sql, sign) => `replace(${sql}, char(${sign}), '')`, name)})`;

/** Whether it could be the one that the clue `n` is about. */
const fits = (name: string) =>
  `${lettersIn(name)} BETWEEN n.value->>0 AND n.value->>1 AND ${name} LIKE n.value->>2`;

interface Wanted {
  /** Also what is called like this with a number, for finding one that is free (`freeName`). */
  numbered?: boolean;
}

/** Every concept that is called like one of these, by its name or another one. Others can be among them. */
export function withNames(
  names: readonly string[],
  { numbered = false }: Wanted = {},
): Selection<'concepts'> {
  const clues = names.filter(nameKey).flatMap((name) => {
    if (!numbered) return [clueOf(name)];
    const { first, rest } = takeNameApart(name);
    return [clueOf(name, NUMBER), clueOf(`${first}${rest}`, NUMBER)];
  });
  const asked = JSON.stringify(clues);
  const found = {
    select: `SELECT i.id FROM json_each(?) n CROSS JOIN concepts i INDEXED BY concepts_by_letters
      WHERE i.workspace_id = ${CURRENT_WORKSPACE} AND ${fits('i.title')}
      UNION ALL SELECT i.id FROM concepts i INDEXED BY concepts_with_other_names, json_each(i.other_names) o, json_each(?) n
      WHERE i.workspace_id = ${CURRENT_WORKSPACE} AND i.other_names <> '[]' AND ${fits('o.value')}`,
    values: [asked, asked],
  };
  return { ...select('concepts', isOneOf('t.id', found)), ...(!numbered && { names }) };
}

/**
 * No two concepts share a name, and a program can choose another one. `own` is the one that is to get it. Whoever asks has loaded `withNames`.
 */
export function requireFreeName(
  copy: WorkingCopy,
  name: string,
  { own, place = 'body.title' }: { own?: Concept; place?: string } = {},
): void {
  const other = conceptCalled(copy.list('concepts'), name, own);
  if (!other) return;
  const isItsName = isSameName(other.title, name);
  const taken = isItsName
    ? `"${other.title}" exists already`
    : `"${name}" is another name of "${other.title}"`;
  throw new ApiError(
    'inconsistent',
    copy.before.get('concepts', other.id)
      ? `${place}: ${taken}, "${other.id}". No two concepts share a name, so change that one, or choose another name`
      : `${place}: "${name}" is there twice in what you send. No two concepts share a name`,
  );
}

/** The same for everything that a concept is to be called. */
export function requireFreeNames(
  copy: WorkingCopy,
  {
    title,
    otherNames = [],
  }: { title?: string | undefined; otherNames?: readonly string[] | undefined },
  own?: Concept,
): void {
  if (title !== undefined) requireFreeName(copy, title, { own });
  for (const name of otherNames) requireFreeName(copy, name, { own, place: 'body.otherNames' });
}

/** What programs hear about those that got a number, because something came back and there was nobody to ask. */
export const renamedSchema = z
  .array(
    z.object({
      id: z.string(),
      wanted: z.string(),
      title: z.string(),
      isOther: z.boolean().meta({
        description: 'true: `wanted` was one of its other names, and it does not have it any more',
      }),
    }),
  )
  .meta({
    description:
      'Concepts of which another one has a name by now. No two share one, so these have a number behind it: `title` is how they are called now, and `wanted` how they were',
  });

/** Those of these names that more than one topic has once everything is saved. Nothing forbids that. */
export function repeatedTopics(copy: WorkingCopy, names: readonly string[]) {
  const found = new Map(names.map((name) => [nameKey(name), { name, ids: [] as string[] }]));
  for (const { id, name } of copy.list('topics')) found.get(nameKey(name))?.ids.push(id);
  return [...found.values()].filter(({ ids }) => ids.length > 1);
}
