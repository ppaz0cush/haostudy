import { onOneLine } from '../lines';

/** Case- and accent-insensitive form used for every search ("Đồng bộ" matches "dong bo"). */
export const normalizeText = (text: string): string => fold(text).trim();

const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();

/**
 * The same form letter by letter, with the position of each of its letters in the text. The last position is the end of
 * the text. Accents and spaces change the length, so a place in one form says nothing about the other.
 */
export function foldLetters(text: string): { folded: string; positions: number[] } {
  let folded = '';
  const positions: number[] = [];
  let at = 0;
  for (const letter of text) {
    const plain = fold(letter);
    folded += plain;
    for (let index = 0; index < plain.length; index++) positions.push(at);
    at += letter.length;
  }
  positions.push(at);
  return { folded, positions };
}

/**
 * What counts in a name: all of its words, whether they are written large or small and however the accents are stored. With accents, because "má" and "ma" are two names. Empty for a name without
 * words.
 */
export const nameKey = (name: string): string => onOneLine(name).normalize().toLowerCase();

export const isSameName = (a: string, b: string): boolean => nameKey(a) === nameKey(b);

export const queryWords = (query: string): string[] =>
  normalizeText(query).split(/\s+/).filter(Boolean);

export function containsWords(text: string, words: readonly string[]): boolean {
  if (words.length === 0) return true;
  const haystack = normalizeText(text);
  return words.every((word) => haystack.includes(word));
}

/** Relevance of `text` for `query`: 0 means no match, higher is better. */
function matchScore(query: string, text: string): number {
  const needle = normalizeText(onOneLine(query));
  if (!needle) return 0;
  const haystack = normalizeText(onOneLine(text));
  const brevity = Math.max(0, 10 - haystack.length / 10);
  if (haystack === needle) return 100;
  if (haystack.startsWith(needle)) return 80 + brevity;
  const words = haystack.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.some((word) => word.startsWith(needle))) return 60 + brevity;
  const initials = words.map((word) => word[0]).join('');
  if (needle.length > 1 && initials.startsWith(needle)) return 50 + brevity;
  if (haystack.includes(needle)) return 40 + brevity;
  const parts = needle.split(/\s+/);
  if (parts.length > 1 && parts.every((part) => haystack.includes(part))) return 30 + brevity;
  return needle.length >= 4 && isTypoOf(needle, words) ? 10 + brevity : 0;
}

/** True when one word differs from the query by a single edit. */
function isTypoOf(needle: string, words: readonly string[]): boolean {
  return words.some(
    (word) => Math.abs(word.length - needle.length) <= 1 && isWithinOneEdit(needle, word),
  );
}

function isWithinOneEdit(a: string, b: string): boolean {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1);
}

/** What fits to the query, the best first. Of something with several names, the one that fits best counts. */
export function rankByText<T>(
  items: Iterable<T>,
  query: string,
  getText: (item: T) => string | readonly string[],
  limit = Number.POSITIVE_INFINITY,
): T[] {
  const scored: { item: T; score: number; text: string }[] = [];
  for (const item of items) {
    const texts = [getText(item)].flat();
    // The words can also be in several of its names.
    const found = bestOf(query, texts.length > 1 ? [...texts, texts.join(' ')] : texts);
    if (found) scored.push({ item, ...found });
  }
  scored.sort((a, b) => b.score - a.score || a.text.localeCompare(b.text));
  return scored.slice(0, limit).map(({ item }) => item);
}

function bestOf(query: string, texts: readonly string[]): { text: string; score: number } | null {
  let best: { text: string; score: number } | null = null;
  for (const text of texts) {
    const score = matchScore(query, text);
    if (score > (best?.score ?? 0)) best = { text, score };
  }
  return best;
}

/** The one of these other names by which somebody has found it who looks for this. Undefined when it is the name itself, or none. */
export function foundAs(
  query: string,
  name: string,
  otherNames: readonly string[],
): string | undefined {
  const best = bestOf(query, [name, ...otherNames])?.text;
  return best === name ? undefined : best;
}
