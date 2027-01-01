import { beforeAll, describe, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import {
  buildAdjacency,
  connectionsOf,
  exploreFrom,
  type Direction,
  type Id,
  type Relationship,
} from '@/domain';
import { concept, kind } from '../testing/records';
import { startProgram, type Program } from '../testing/program';
import type { Graph } from './schema';

const T = '2026-01-02T03:04:05.678Z';
const dates = { createdAt: T, updatedAt: T };
const KINDS = ['rlt_uses', 'rlt_causes'];

/** Always the same numbers, so that a failure can be repeated. */
let seed = 7;
const upTo = (limit: number) => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed % limit;
};

const ids = Array.from({ length: 60 }, (_, index) => `cpt_${String(index).padStart(2, '0')}`);
const relationships: Relationship[] = Array.from({ length: 90 }, (_, index) => {
  const source = upTo(60);
  return {
    id: `rel_${index}`,
    sourceId: ids[source]!,
    targetId: ids[(source + 1 + upTo(59)) % 60]!,
    typeId: KINDS[upTo(2)]!,
    directed: upTo(3) > 0,
    label: `says ${index}`,
    note: '',
    ...dates,
  };
});
const records: RecordChange[] = [
  ...KINDS.map(kind),
  ...ids.map((id) => concept(id)),
  ...relationships.map((value): RecordChange => ({ table: 'relationships', id: value.id, value })),
];

let program: Program;
beforeAll(async () => {
  program = await startProgram();
  await program.store(records);
});

const adjacency = buildAdjacency(relationships);

describe.each([1, 2, 3, 4])('with %i steps', (depth) => {
  describe.each<Direction>(['any', 'outgoing', 'incoming'])('%s', (direction) => {
    it.each([
      ['all kinds', undefined],
      ['one kind', ['rlt_uses']],
    ])('finds what the app shows: %s', async (_, kindIds) => {
      const options = { direction, ...(kindIds && { typeIds: kindIds }) };
      const query = `depth=${depth}&direction=${direction}${kindIds ? `&kindIds=${kindIds[0]}` : ''}`;
      for (const centerId of ['cpt_00', 'cpt_11']) {
        const { distances } = exploreFrom(adjacency, { centerId, depth, ...options });
        const expected = new Map(distances);

        const all = await program.ask<Graph>('GET', `/graph?of=${centerId}&limit=200&${query}`);
        expect(new Map(all.concepts.map(({ id, steps }) => [id, steps]))).toEqual(expected);
        expect(all.total).toBe(expected.size);

        const limit = Math.max(1, Math.floor(expected.size / 2));
        const some = await program.ask<Graph>(
          'GET',
          `/graph?of=${centerId}&limit=${limit}&${query}`,
        );
        const links = (id: Id) =>
          connectionsOf(adjacency, id, options).filter(({ otherId }) => expected.has(otherId))
            .length;
        // Several can be equally important, so only their importance can be compared.
        const importance = [...expected]
          .map(([id, steps]) => ({ steps, links: links(id) }))
          .toSorted((x, y) => x.steps - y.steps || y.links - x.links);
        const isEverything = limit >= expected.size;
        expect(some.total).toBe(expected.size);
        if (!isEverything) {
          expect(some.concepts.map(({ id, steps }) => ({ steps, links: links(id) }))).toEqual(
            importance.slice(0, limit),
          );
        }
      }
    });
  });
});

it('has the lines between everything it found', async () => {
  const graph = await program.ask<Graph>('GET', `/graph?of=cpt_00&depth=2&limit=200`);
  const found = new Set(graph.concepts.map(({ id }) => id));
  const expected = relationships.filter(
    ({ sourceId, targetId }) => found.has(sourceId) && found.has(targetId),
  );
  expect(graph.lines.map(({ says }) => says).toSorted()).toEqual(
    expected.map(({ label }) => label).toSorted(),
  );
});

it('begins with something that exists', async () => {
  const answer = await program.ask('GET', '/graph?of=cpt_nope');
  expect(answer.error?.message).toMatch(/There is no concept "cpt_nope"/);
});
