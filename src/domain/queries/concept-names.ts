import type { Id } from '../entities/common';
import type { Concept } from '../entities/concept';
import { onOneLine } from '../lines';
import { nameKey, rankByText } from './text';

type Named = Pick<Concept, 'title' | 'otherNames'>;

/** Everything that a concept is called, first its name. */
export const namesOf = ({ title, otherNames }: Named): string[] => [title, ...otherNames];

/** Thousands are compared with each name that is typed. A concept with another name is another object. */
const keys = new WeakMap<Named, readonly string[]>();
/** The same for comparing (`nameKey`). */
export function keysOf(concept: Named): readonly string[] {
  const known = keys.get(concept);
  if (known) return known;
  const own = namesOf(concept).map(nameKey);
  keys.set(concept, own);
  return own;
}

/** Other names as they are stored: each on one line, none of them empty, twice, or the name itself. */
export function tidyOtherNames(title: string, otherNames: readonly string[]): string[] {
  const seen = new Set(['', nameKey(title)]);
  return otherNames.map(onOneLine).filter((name) => {
    const key = nameKey(name);
    return !seen.has(key) && seen.add(key);
  });
}

/**
 * The concept that stands in the way of this name, because no two share one: neither the name nor one of the other names. `own` is the concept that is to get it: one that is called like that
 * already may stay so, also when a backup has brought another one with its name.
 */
export function conceptCalled(
  concepts: Iterable<Concept>,
  name: string,
  own?: Concept,
): Concept | undefined {
  const key = nameKey(name);
  if (!key || (own && keysOf(own).includes(key))) return undefined;
  let alsoCalled: Concept | undefined;
  for (const concept of concepts) {
    if (concept.id === own?.id) continue;
    const place = keysOf(concept).indexOf(key);
    if (place === 0) return concept;
    if (place > 0) alsoCalled ??= concept;
  }
  return alsoCalled;
}

/** Whether a concept is called exactly like this, by its name or by another one. */
export const isCalled = (concept: Named, name: string): boolean => {
  const key = nameKey(name);
  return key !== '' && keysOf(concept).includes(key);
};

/** The concepts that fit to these words by one of their names, the best first. */
export const rankConcepts = (
  concepts: Iterable<Concept>,
  words: string,
  limit?: number,
): Concept[] => rankByText(concepts, words, namesOf, limit);

/** More than these are not of the app. "Olympics (2024)" is no 2024th one. */
const MOST_NUMBERED = 99;

/** The number stands behind the first line, which is what lists show. Null when there is none that the app could have given. */
export function takeNameApart(name: string): {
  first: string;
  number: number | null;
  rest: string;
} {
  const text = name.trim();
  const [line = ''] = text.split('\n', 1);
  const rest = text.slice(line.length);
  const [, first, number] = /^(.*\S)\s+\((\d+)\)\s*$/u.exec(line) ?? [];
  return first !== undefined && Number(number) <= MOST_NUMBERED
    ? { first, number: Number(number), rest }
    : { first: line.trimEnd(), number: null, rest };
}

/** Where nobody can be asked: this name, or "Kafka (2)", "Kafka (3)" if others have it. `ownId` is the concept that is to get it. */
export function freeName(concepts: Iterable<Concept>, wanted: string, ownId?: Id): string {
  const key = nameKey(wanted);
  if (!key) return wanted;
  const taken = new Set<string>();
  for (const concept of concepts) {
    if (concept.id !== ownId) for (const other of keysOf(concept)) taken.add(other);
  }
  if (!taken.has(key)) return wanted;
  const { first, number, rest } = takeNameApart(wanted);
  // "Kafka (2)" goes on with 3, if there is a "Kafka".
  const goesOn = number !== null && taken.has(nameKey(first + rest));
  const line = goesOn || number === null ? first : `${first} (${number})`;
  for (let next = goesOn ? number + 1 : 2; ; next++) {
    const name = `${line} (${next})${rest}`;
    if (!taken.has(nameKey(name))) return name;
  }
}
