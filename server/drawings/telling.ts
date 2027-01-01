import { firstLine, onOneLine, type Id } from '@/domain';

/** What somebody has to know who tells a drawing and only has the ids of concepts. */
export type TitleOf = (conceptId: Id) => string | undefined;

/** One thing on a drawing, whichever kind of drawing it is. */
interface Told {
  words: string;
  conceptId: Id | null;
  note?: string | undefined;
  /** What else there is to say about it. */
  more?: readonly string[];
}

/** Several lines of his own stay apart, but do not look like several things. */
const inOneLine = (text: string): string =>
  text.split('\n').map(onOneLine).filter(Boolean).join(' / ');

/** Below what it is about. */
const noteBelow = (note = ''): string[] =>
  note.trim() ? [`  Note: ${note.trim().replaceAll('\n', '\n  ')}`] : [];

/** With what it leads to. Its words are often those of the concept, and are not said twice then. */
export function tellThing({ words, conceptId, note, more = [] }: Told, titleOf: TitleOf): string {
  const own = inOneLine(words) || 'without words';
  const title = conceptId === null ? undefined : titleOf(conceptId);
  const isSame = title !== undefined && inOneLine(title) === own;
  const leads = !conceptId
    ? []
    : title === undefined
      ? ['points to a concept that does not exist any more']
      : isSame
        ? []
        : [`points to the concept "${firstLine(title)}" (${conceptId})`];
  return [
    `- ${[isSame ? `${own} (${conceptId})` : own, ...more, ...leads].join(', ')}`,
    ...noteBelow(note),
  ].join('\n');
}

interface ToldArrow {
  from: string;
  to: string;
  sign?: '→' | '←' | '↔' | '—';
  words: string;
  note?: string | undefined;
  more?: readonly string[];
}

export const tellArrow = ({ from, to, sign = '→', words, note, more = [] }: ToldArrow): string => {
  const said = [inOneLine(words), ...more].filter(Boolean).join(', ');
  return [`- ${from} ${sign} ${to}${said && `: ${said}`}`, ...noteBelow(note)].join('\n');
};

/** What arrows call the things at their ends. Two with the same words are told apart by a number. */
export function namesOf(things: readonly { id: string; words: string }[]): Map<string, string> {
  const used = new Map<string, number>();
  return new Map(
    things.map(({ id, words }) => {
      const name = firstLine(words) || 'something without words';
      const count = (used.get(name) ?? 0) + 1;
      used.set(name, count);
      return [id, count === 1 ? name : `${name} [${count}]`];
    }),
  );
}

/** From top to bottom, and from left to right where they begin at about the same height. */
export function inReadingOrder<T extends { x: number; y: number }>(things: readonly T[]): T[] {
  const rows: T[][] = [];
  for (const thing of things.toSorted((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && thing.y - row[0]!.y < SAME_ROW) row.push(thing);
    else rows.push([thing]);
  }
  return rows.flatMap((row) => row.toSorted((a, b) => a.x - b.x));
}
const SAME_ROW = 24;

/** A heading and what belongs below it, or nothing when that is nothing. */
export const section = (title: string, lines: readonly string[]): string[] =>
  lines.length > 0 ? [[title, ...lines].join('\n')] : [];
