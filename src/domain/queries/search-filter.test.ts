import { describe, expect, it } from 'vitest';
import { EMPTY_DRAWING } from '../entities';
import {
  EMPTY_SEARCH_FILTER,
  isSameSearch,
  itemsOnBoards,
  matchSearch,
  whyNeverFound,
  type SearchFilter,
  type SearchType,
} from './search-filter';

const NOTHING = { topicIds: [], subpageIds: [] };
/** Everything that there is, by its id. */
const THINGS: Record<string, [SearchType, { topicIds?: string[]; subpageIds?: string[] }]> = {
  cpt_kafka: ['concept', { topicIds: ['top_kafka'], subpageIds: ['sub_later'] }],
  cpt_both: ['concept', { topicIds: ['top_redis', 'top_kafka'], subpageIds: [] }],
  cpt_alone: ['concept', NOTHING],
  qst_kafka: ['question', { topicIds: ['top_kafka'], subpageIds: [] }],
  brd_graph: ['board', { topicIds: ['top_redis'], subpageIds: ['sub_later'] }],
  brd_other: ['board', NOTHING],
  top_kafka: ['topic', {}],
  top_redis: ['topic', {}],
  sub_later: ['subpage', {}],
  sub_inside: ['subpage', {}],
};
const SCENE = { elements: [{ link: '/questions/qst_kafka' }, { link: '/concepts/cpt_both' }] };
const ON_BOARDS = itemsOnBoards([{ conceptId: 'cpt_kafka' }], [{ ...EMPTY_DRAWING, scene: SCENE }]);
const found = (filter: Partial<SearchFilter>) => {
  const fits = matchSearch({ ...EMPTY_SEARCH_FILTER, ...filter }, ON_BOARDS);
  return Object.entries(THINGS).flatMap(([id, [type, item]]) =>
    fits(type, { id, ...item }) ? [id] : [],
  );
};

describe('the filters of the search', () => {
  it('leave everything as it is until one is chosen', () => {
    expect(found({})).toEqual(Object.keys(THINGS));
    expect(found({ titlesOnly: true })).toEqual(Object.keys(THINGS));
  });

  it('find what belongs to something, and that itself', () => {
    expect(found({ topicIds: ['top_kafka'] })).toEqual([
      'cpt_kafka',
      'cpt_both',
      'qst_kafka',
      'top_kafka',
    ]);
    expect(found({ subpageIds: ['sub_later'] })).toEqual(['cpt_kafka', 'brd_graph', 'sub_later']);
    expect(found({ boardIds: ['brd_graph'] })).toEqual([
      'cpt_kafka',
      'cpt_both',
      'qst_kafka',
      'brd_graph',
    ]);
  });

  it('mean any of the values of one, and all of the different ones', () => {
    expect(found({ types: ['question', 'subpage'] })).toEqual([
      'qst_kafka',
      'sub_later',
      'sub_inside',
    ]);
    expect(found({ topicIds: ['top_kafka', 'top_redis'], types: ['board', 'topic'] })).toEqual([
      'brd_graph',
      'top_kafka',
      'top_redis',
    ]);
    expect(found({ topicIds: ['top_kafka'], subpageIds: ['sub_later'] })).toEqual(['cpt_kafka']);
  });

  it('find nothing by what is gone, instead of everything', () => {
    expect(found({ topicIds: ['top_gone'] })).toEqual([]);
    expect(found({ topicIds: ['top_gone', 'top_redis'] })).toEqual([
      'cpt_both',
      'brd_graph',
      'top_redis',
    ]);
  });

  it('are the same in any order', () => {
    const filter = { ...EMPTY_SEARCH_FILTER, topicIds: ['a', 'b'] };
    expect(isSameSearch(filter, { ...filter, topicIds: ['b', 'a'] })).toBe(true);
    expect(isSameSearch(filter, { ...filter, topicIds: ['a'] })).toBe(false);
    expect(isSameSearch(filter, { ...filter, titlesOnly: true })).toBe(false);
  });
});

it('says what a workspace does not have, so that no template of the search is useless', () => {
  const ask = (filter: Partial<SearchFilter>) => ({ ...EMPTY_SEARCH_FILTER, ...filter });
  expect(whyNeverFound('main', ask({ types: ['question'], boardIds: ['b'] }))).toBeNull();
  expect(whyNeverFound('draft', ask({ types: ['question'] }))).toMatch(/Draft/);
  expect(whyNeverFound('draft', ask({ boardIds: ['b'] }))).toBeNull();
  expect(whyNeverFound('wiki', ask({ boardIds: ['b'] }))).toMatch(/no boards/);
  expect(whyNeverFound('wiki', ask({ types: ['concept'], topicIds: ['t'] }))).toBeNull();
  expect(whyNeverFound('tech', ask({ types: ['concept', 'topic'], topicIds: ['t'] }))).toBeNull();
  for (const old of [
    { types: ['question'] },
    { types: ['board'] },
    { subpageIds: ['s'] },
  ] as const) {
    expect(whyNeverFound('life', ask(old)), JSON.stringify(old)).toMatch(/Tech and Life/);
  }
});
