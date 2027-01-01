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

/**
 * Where nobody can be asked: this name, or "Kafka (2)", "Kafka (3)" if others have it. The number stands behind the first line, which is what lists show. `ownId` is the concept that is to
 * get it.
 */
export function freeName(concepts: Iterable<Concept>, wanted: string, ownId?: Id): string {
  const key = nameKey(wanted);
  if (!key) return wanted;
  const taken = new Set<string>();
  for (const concept of concepts) if (concept.id !== ownId) taken.add(keyOfConcept(concept));
  if (!taken.has(key)) return wanted;
  const [line = ''] = wanted.trimStart().split('\n', 1);
  const rest = wanted.trimStart().slice(line.length);
  const [, before = '', number] = /^(.*\S)\s+\((\d+)\)\s*$/u.exec(line) ?? [];
  // "Kafka (2)" goes on with 3, if there is a "Kafka".
  const goesOn = Number(number) <= MOST_NUMBERED && taken.has(nameKey(before + rest));
  const first = goesOn ? before : line.trimEnd();
  for (let next = goesOn ? Number(number) + 1 : 2; ; next++) {
    const name = `${first} (${next})${rest}`;
    if (!taken.has(nameKey(name))) return name;
  }
}
