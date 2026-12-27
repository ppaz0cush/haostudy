/** What an answer can have at most. AIs cut off what is longer, or put it aside without reading it. */
export const MAX_ANSWER = 40_000;

/** As it is sent: a quotation mark or a new line in a text takes two characters. */
export const sizeOf = (value: unknown): number => JSON.stringify(value).length;

/** Whoever asks for the next part gets on, even if there is no room left. */
const LEAST = 100;

const LETTERS = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Where the letter begins that this position is in: an emoji, or a letter with its accents, can be many characters. */
const letterAt = (text: string, position: number): number =>
  // Most texts are read from their beginning, and looking for letters is slow.
  position === 0 ? 0 : (LETTERS.segment(text).containing(position)?.index ?? text.length);

interface Part {
  part: string;
  /** Where to go on; null at the end. */
  next: number | null;
}

/** The part of a text that there is room for. It ends with a line or a word if there is one near its end. */
export function partOf(text: string, wanted: number, from = 0): Part {
  const room = Math.max(wanted, LEAST);
  const start = letterAt(text, from);
  let end = Math.min(start + room, text.length);
  const size = () => sizeOf(text.slice(start, end));
  while (size() > room) end = start + Math.floor(((end - start) * room) / size());
  if (end === text.length) return { part: text.slice(start), next: null };
  const isNear = (position: number) => position > start + (end - start) * 0.75;
  const line = text.lastIndexOf('\n', end - 1) + 1;
  const word = text.lastIndexOf(' ', end - 1) + 1;
  const letter = letterAt(text, end);
  const next = [line, word].find(isNear) ?? (letter > start ? letter : end);
  return { part: text.slice(start, next), next };
}

/** The same with short texts wherever a text is too long for a list. "…" at its end shows that. */
export function withShortTexts<T>(value: T, room = 2_000): T {
  if (typeof value === 'string') {
    const { part, next } = partOf(value, room);
    return (next === null ? value : `${part.trimEnd()}…`) as T;
  }
  if (Array.isArray(value)) return value.map((item) => withShortTexts<unknown>(item, room)) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, part]) => [name, withShortTexts<unknown>(part, room)]),
  ) as T;
}

/**
 * A record in a list. Without its version when a text of it was cut off, because with that an AI could replace the whole text although it has
 * only seen the beginning.
 */
export function shortRecord<T extends object>(record: T, room?: number): T {
  const short = withShortTexts(record, room);
  const names = Object.keys(record) as (keyof T)[];
  const isCut = names.some((it) => typeof record[it] === 'string' && short[it] !== record[it]);
  return isCut ? { ...short, version: undefined } : short;
}

/** As many of the first items as there is room for, and at least one, so that whoever turns the pages gets on. */
export function fitting<T>(items: readonly T[], room: number): T[] {
  let used = 0;
  const end = items.findIndex((item) => (used += sizeOf(item) + 1) > room);
  return end === -1 ? [...items] : items.slice(0, Math.max(1, end));
}
