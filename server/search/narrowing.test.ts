import { beforeAll, expect, it } from 'vitest';
import type { FoundPage, RecordChange } from '@/contract';
import {
  EMPTY_SEARCH_FILTER,
  matchSearch,
  withAllBelow,
  type SearchFilter,
  type SearchType,
} from '@/domain';
import { startProgram, type Program } from '../testing/program';
import { concept, text, topic } from '../testing/records';

/**
 * The app looks through the titles in memory, and the server through the texts. Both have to leave out the same, so whoever changes the rule in one of them is
 * reminded of the other.
 */
const pick = <T>(values: readonly T[], index: number): T => values[index % values.length]!;

const TOPICS = [
  { id: 'top_0', parentId: null },
  { id: 'top_1', parentId: 'top_0' },
  { id: 'top_2', parentId: null },
];
const items: { type: SearchType; change: RecordChange }[] = [
  ...Array.from({ length: 20 }, (_, index) => ({
    type: 'concept' as const,
    change: concept(`cpt_${index}`, {
      topicIds: pick([[], ['top_0'], ['top_1', 'top_2'], ['top_2']], index),
      title: index % 2 ? `Word ${index}` : `Number ${index}`,
      missed: index % 4 ? 'word' : '',
      documentId: index % 5 ? null : `doc_${index}`,
    }),
  })),
  ...TOPICS.map(({ id, parentId }) => ({
    type: 'topic' as const,
    change: {
      ...topic(id),
      value: { ...topic(id).value, name: `Word ${id}`, parentId },
    } as RecordChange,
  })),
];

let program: Program;
beforeAll(async () => {
  program = await startProgram();
  await program.store([
    ...[0, 5, 10, 15].map((index) => text(`doc_${index}`, 'Another word')),
    ...items.filter(({ type }) => type === 'topic').map(({ change }) => change),
    ...items
      .filter(({ type, change }) => type === 'concept' && change.id !== 'cpt_4')
      .map(({ change }) => change),
  ]);
});

/** As the app asks: a topic stands for everything below it as well. */
const shown = (filter: Partial<SearchFilter>) => {
  const topicIds = [...withAllBelow(TOPICS, filter.topicIds ?? [])];
  const isWanted = matchSearch({ ...EMPTY_SEARCH_FILTER, ...filter, topicIds });
  return items
    .filter(({ type, change }) => isWanted(type, change.value as { id: string }))
    .map(({ change: { id } }) => id)
    .filter((id) => !WITHOUT_WORD.has(id));
};
/** Nothing says "word" there, or they are not stored. */
const WITHOUT_WORD = new Set(['cpt_4', 'cpt_8', 'cpt_12', 'cpt_16']);

const found = async (filter: Partial<SearchFilter>, more = '') => {
  const query = (['types', 'topicIds'] as const).flatMap((list) =>
    filter[list]?.length ? [`&${list}=${filter[list].join(',')}`] : [],
  );
  const page = await program.ask<FoundPage>(
    'GET',
    `/search?query=word&limit=50${query.join('')}${more}`,
  );
  expect(page.items).toHaveLength(page.total);
  return page.items.map(({ id }) => id);
};

it.each<Partial<SearchFilter>>([
  {},
  { types: ['concept'] },
  { topicIds: ['top_0'] },
  { topicIds: ['top_0', 'top_2'], types: ['concept'] },
  { topicIds: ['top_1'], types: ['topic'] },
  { topicIds: ['top_2', 'top_gone'] },
])('finds what the app shows for the same filter: %j', async (filter) => {
  const expected = shown(filter);
  expect(expected).not.toEqual([]);
  expect((await found(filter)).toSorted()).toEqual(expected.toSorted());
});

it('finds nothing for a topic that is gone, instead of everything', async () => {
  expect(await found({ topicIds: ['top_gone'] })).toEqual([]);
});

it('can ask for titles only, or for everything else', async () => {
  const titles = await found({ topicIds: ['top_0'] }, '&titles=only');
  const others = await found({ topicIds: ['top_0'] }, '&titles=no');
  expect(titles).toContain('cpt_1');
  expect(others).toContain('cpt_2');
  expect([...titles, ...others].toSorted()).toEqual(
    (await found({ topicIds: ['top_0'] })).toSorted(),
  );
});
