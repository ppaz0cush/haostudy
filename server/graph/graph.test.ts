import { beforeAll, describe, expect, it } from 'vitest';
import type { RecordChange, WireRecords } from '@/contract';
import {
  buildAdjacency,
  connectionsOf,
  exploreFrom,
  type Direction,
  type Id,
  type Relationship,
} from '@/domain';
import { NO_TYPE } from '../testing/records';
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

const concepts = Array.from({ length: 60 }, (_, index): WireRecords['concepts'] => ({
  id: `cpt_${String(index).padStart(2, '0')}`,
  title: `Concept ${index}`,
  description: '',
  topicIds: [],
  subpageIds: [],
  status: 'new',
  priority: 'medium',
  documentId: null,
  datesSetAt: null,
  archivedAt: index % 9 === 8 ? T : null,
  ...NO_TYPE,
  ...dates,
}));
const relationships: Relationship[] = Array.from({ length: 90 }, (_, index) => {
  const source = upTo(60);
  return {
    id: `rel_${index}`,
    sourceId: concepts[source]!.id,
    targetId: concepts[(source + 1 + upTo(59)) % 60]!.id,
    typeId: KINDS[upTo(2)]!,
    directed: upTo(3) > 0,
    label: `says ${index}`,
    note: '',
    ...dates,
  };
});
const ATTACHED = ['cpt_03', 'cpt_08', 'cpt_20'];

const records: RecordChange[] = [
  ...KINDS.map((id, order): RecordChange => ({
    table: 'relationshipTypes',
    id,
    value: {
      id,
      name: id,
      inverseName: id,
      directed: true,
      color: 'gray',
      line: 'solid',
      order,
      ...dates,
    },
  })),
  ...concepts.map((value): RecordChange => ({ table: 'concepts', id: value.id, value })),
  ...relationships.map((value): RecordChange => ({ table: 'relationships', id: value.id, value })),
];

let program: Program;
let question: Id;
beforeAll(async () => {
  program = await startProgram();
  await program.store(records);
  question = await program.create('/questions', { title: 'Why?', conceptIds: ATTACHED });
});

const adjacency = buildAdjacency(relationships);
const archived = new Set(concepts.filter(({ archivedAt }) => archivedAt).map(({ id }) => id));
const isVisible = (id: Id) => !archived.has(id);

describe.each([1, 2, 3, 4])('with %i steps', (depth) => {
  describe.each<Direction>(['any', 'outgoing', 'incoming'])('%s', (direction) => {
    it.each([
      ['all kinds', undefined],
      ['one kind', ['rlt_uses']],
    ])('finds what the app shows: %s', async (_, kindIds) => {
      const options = { direction, isVisible, ...(kindIds && { typeIds: kindIds }) };
      const query = `depth=${depth}&direction=${direction}${kindIds ? `&kindIds=${kindIds[0]}` : ''}`;
      for (const centerId of ['cpt_00', 'cpt_11', question]) {
        const isQuestion = centerId === question;
        const { distances } = exploreFrom(adjacency, {
          centerId,
          depth,
          ...options,
          ...(isQuestion && { attachedIds: ATTACHED }),
        });
        const expected = new Map(distances);
        if (isQuestion) expected.delete(question);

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

it('has the connections between everything it found', async () => {
  const graph = await program.ask<Graph>('GET', `/graph?of=cpt_00&depth=2&limit=200`);
  const found = new Set(graph.concepts.map(({ id }) => id));
  const expected = relationships.filter(
    ({ sourceId, targetId }) => found.has(sourceId) && found.has(targetId),
  );
  expect(graph.connections.map(({ says }) => says).toSorted()).toEqual(
    expected.map(({ label }) => label).toSorted(),
  );
});

it('begins with something that exists', async () => {
  const answer = await program.ask('GET', '/graph?of=cpt_nope');
  expect(answer.error?.message).toMatch(/There is no concept or question "cpt_nope"/);
});
