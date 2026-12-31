import { beforeAll, expect, it } from 'vitest';
import type { FoundPage, RecordChange } from '@/contract';
import {
  EMPTY_DRAWING,
  EMPTY_SEARCH_FILTER,
  itemsOnBoards,
  matchSearch,
  type BoardNode,
  type DrawingContent,
  type SearchFilter,
  type SearchType,
} from '@/domain';
import { startProgram, type Program } from '../testing/program';
import { board, concept, drawing, place, question, text, topic } from '../testing/records';

/**
 * The app looks through the titles in memory, and the server through the texts. Both have to leave out the same, so whoever changes the rule in one of them is
 * reminded of the other.
 */
const pick = <T>(values: readonly T[], index: number): T => values[index % values.length]!;
const mixed = (index: number) => ({
  topicIds: pick([[], ['top_0'], ['top_1', 'top_0'], ['top_2']], index),
  subpageIds: pick([[], ['sub_0', 'sub_1'], [], [], ['sub_1']], index),
});

const DATES = { createdAt: '2026-01-02T03:04:05.678Z', updatedAt: '2026-01-02T03:04:05.678Z' };

const LINKS = {
  elements: [
    { type: 'rectangle', link: '/concepts/cpt_5#b_1' },
    { type: 'ellipse', link: 'https://example.com/main/questions/qst_3' },
    { type: 'text', link: '/questions/qst_4', text: 'see /concepts/cpt_6, or "/concepts/cpt_7"' },
    { type: 'text', link: 'https://example.com/concepts', text: '/concepts/' },
    { type: 'arrow', link: '/concepts/cpt_gone' },
  ],
};
const DRAWN: DrawingContent = { ...EMPTY_DRAWING, scene: LINKS };
const NODES: [string, string][] = [
  ['brd_graph', 'cpt_1'],
  ['brd_graph', 'cpt_2'],
  ['brd_other', 'cpt_2'],
  ['brd_other', 'cpt_3'],
];

const items: { type: SearchType; change: RecordChange }[] = [
  ...Array.from({ length: 20 }, (_, index) => ({
    type: 'concept' as const,
    change: concept(`cpt_${index}`, { ...mixed(index), title: `Word ${index}` }),
  })),
  ...Array.from({ length: 20 }, (_, index) => ({
    type: 'question' as const,
    change: question(`qst_${index}`, {
      ...mixed(index + 1),
      note: 'word',
      answerDocumentId: index % 5 ? null : `doc_${index}`,
    }),
  })),
  ...['top_0', 'top_1', 'top_2'].map((id) => ({
    type: 'topic' as const,
    change: { ...topic(id), value: { ...topic(id).value, name: `Word ${id}` } } as RecordChange,
  })),
  ...['brd_graph', 'brd_other', 'brd_drawn', 'brd_empty'].map((id, index) => ({
    type: 'board' as const,
    change: {
      ...board(id, `Word ${id}`),
      value: {
        ...board(id, `Word ${id}`).value,
        ...mixed(index),
        drawingIds: id === 'brd_drawn' ? ['drw_0'] : [],
      },
    } as RecordChange,
  })),
];

let program: Program;
beforeAll(async () => {
  program = await startProgram();
  await program.store([
    ...['sub_0', 'sub_1'].map((id): RecordChange => ({
      table: 'subpages',
      id,
      value: { id, scope: 'concepts', parentId: null, name: id, order: 0, ...DATES },
    })),
    drawing('drw_0', JSON.stringify(DRAWN)),
    ...[0, 5, 10, 15].map((index) => text(`doc_${index}`, 'Another word')),
    ...items.map(({ change }) => change).toSorted((a, b) => rank(a) - rank(b)),
    ...NODES.map(([boardId, conceptId]) =>
      place(`nod_${boardId}_${conceptId}`, boardId, conceptId),
    ),
  ]);
});
/** What others refer to comes first. */
const rank = ({ table }: RecordChange) =>
  ['topics', 'concepts', 'questions', 'boards'].indexOf(table);

const LISTS = ['types', 'topicIds', 'boardIds', 'subpageIds'] as const;

const shown = (filter: Partial<SearchFilter>) => {
  const whole = { ...EMPTY_SEARCH_FILTER, ...filter };
  const isOn = (boardId: string) => whole.boardIds.includes(boardId);
  const nodes = NODES.filter(([boardId]) => isOn(boardId)).map(
    ([, conceptId]): Pick<BoardNode, 'conceptId'> => ({ conceptId }),
  );
  const isWanted = matchSearch(whole, itemsOnBoards(nodes, isOn('brd_drawn') ? [DRAWN] : []));
  return items
    .filter(({ type, change }) => isWanted(type, change.value as { id: string }))
    .map(({ change: { id } }) => id);
};
const found = async (filter: Partial<SearchFilter>, more = '') => {
  const query = LISTS.flatMap((list) =>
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
  { types: ['concept', 'topic'] },
  { topicIds: ['top_0'] },
  { topicIds: ['top_0', 'top_2'], types: ['question'] },
  { topicIds: ['top_1'], types: ['topic', 'board'] },
  { subpageIds: ['sub_1'] },
  { subpageIds: ['sub_0', 'sub_1'], topicIds: ['top_0'] },
  { boardIds: ['brd_graph'] },
  { boardIds: ['brd_graph', 'brd_other'], topicIds: ['top_1'] },
  { boardIds: ['brd_drawn'] },
  { boardIds: ['brd_drawn', 'brd_other'] },
  { boardIds: ['brd_drawn'], types: ['question', 'concept'] },
  { boardIds: ['brd_empty'] },
  { boardIds: ['brd_graph', 'brd_gone'] },
])('finds what the app shows for the same filter: %j', async (filter) => {
  const expected = shown(filter);
  expect(expected).not.toEqual([]);
  expect((await found(filter)).toSorted()).toEqual(expected.toSorted());
});

it('finds nothing for something that is gone, instead of everything', async () => {
  for (const filter of [
    { topicIds: ['top_gone'] },
    { boardIds: ['brd_gone'] },
    { subpageIds: ['sub_gone'] },
    { topicIds: ['top_0'], boardIds: ['brd_empty'], types: ['concept' as const] },
  ]) {
    expect(shown(filter)).toEqual([]);
    expect(await found(filter)).toEqual([]);
  }
});

it('knows what a drawing leads to, and not what it only says', () => {
  expect(shown({ boardIds: ['brd_drawn'] }).toSorted()).toEqual([
    'brd_drawn',
    'cpt_5',
    'qst_3',
    'qst_4',
  ]);
});

it('counts and divides into pages what fits', async () => {
  const path = '/search?query=word&topicIds=top_0&boardIds=brd_graph,brd_drawn&limit=2';
  const all = await program.ask<FoundPage>('GET', path.replace('limit=2', 'limit=50'));
  expect(all.total).toBeGreaterThan(2);
  expect(await program.ask<FoundPage>('GET', path)).toMatchObject({ total: all.total, next: 2 });
  const rest = await program.ask<FoundPage>('GET', `${path}&offset=2`);
  expect(rest.items).toEqual(all.items.slice(2, 4));
  const beyond = await program.ask<FoundPage>('GET', `${path}&offset=40`);
  expect(beyond).toMatchObject({ items: [], total: all.total });
});

it('can ask for titles only, or for everything else', async () => {
  const titles = await found({ topicIds: ['top_0'] }, '&titles=only');
  const others = await found({ topicIds: ['top_0'] }, '&titles=no');
  expect(titles).toContain('cpt_1');
  expect(others).toContain('qst_0');
  expect([...titles, ...others].toSorted()).toEqual(
    (await found({ topicIds: ['top_0'] })).toSorted(),
  );
});
