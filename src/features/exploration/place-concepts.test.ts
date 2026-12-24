import { describe, expect, it } from 'vitest';
import { placeConcepts } from './place-concepts';

const concepts = (...ids: string[]) =>
  ids.map((id, index) => ({ id, title: `Concept ${id}`, distance: index === 0 ? 0 : 1 }));
const star = (center: string, others: readonly string[]) =>
  others.map((target) => ({ source: center, target }));

describe('placeConcepts', () => {
  const around = ['b', 'c', 'd', 'e', 'f'];
  const first = placeConcepts(concepts('a', ...around), star('a', around), new Map());

  it('returns the same placement when nothing changed', () => {
    expect(placeConcepts(concepts('a', ...around), star('a', around), first)).toBe(first);
  });

  it('keeps what is on screen when a few concepts are added', () => {
    const next = placeConcepts(concepts('a', ...around, 'x', 'y'), star('b', ['x', 'y']), first);
    for (const [id, box] of first) expect(next.get(id)).toEqual(box);
    expect(next.get('x')).toBeDefined();
  });

  it('forgets concepts that disappeared and leaves the others alone', () => {
    const next = placeConcepts(concepts('a', 'b'), [], first);
    expect([...next.keys()]).toEqual(['a', 'b']);
    expect(next.get('b')).toEqual(first.get('b'));
  });
});
