import type { Concept, Id } from '../entities';
import { nameKey } from './text';

/** Thousands are compared with each name that is typed. A concept with another name is another object. */
const keys = new WeakMap<Concept, string>();
export function keyOfConcept(concept: Concept): string {
  const known = keys.get(concept);
  if (known !== undefined) return known;
  const key = nameKey(concept.title);
  keys.set(concept, key);
  return key;
}

/**
 * The concept that stands in the way of this name, because no two have the same one. `own` is the concept that is to get it: one that is called like that already may stay so, also when a
 * backup has brought another one with its name.
 */
export function conceptCalled(
  concepts: Iterable<Concept>,
  name: string,
  own?: Concept,
): Concept | undefined {
  const key = nameKey(name);
  if (!key || (own && keyOfConcept(own) === key)) return undefined;
  for (const concept of concepts) {
    if (concept.id !== own?.id && keyOfConcept(concept) === key) return concept;
  }
  return undefined;
}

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
  for (const concept of concepts) if (concept.id !== ownId) taken.add(keyOfConcept(concept));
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
