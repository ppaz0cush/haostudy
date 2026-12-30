import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities/document';
import {
  addArticle,
  addDiagram,
  ancestorsOf,
  articleTree,
  deleteArticle,
  matchesDate,
  moveArticle,
  pastedLink,
  patch,
  revertWiki,
  sectionBlocks,
  sectionsOf,
  sectionWith,
  startWikiTx,
  wikiLink,
  withNoteLinks,
  type Article,
  type WikiChange,
  type WikiRecords,
  type WikiTx,
} from './index';

const now = '2027-01-10T08:00:00.000Z';
const NOTHING: WikiRecords = {
  articles: new Map(),
  diagrams: new Map(),
  layers: new Map(),
  boxNotes: new Map(),
};

function apply(records: WikiRecords, changes: readonly WikiChange[]): WikiRecords {
  const next = Object.fromEntries(
    Object.entries(records).map(([table, map]) => [table, new Map(map as never)]),
  ) as unknown as Record<string, Map<string, unknown>>;
  for (const { table, id, after } of changes) {
    if (after) next[table]!.set(id, after);
    else next[table]!.delete(id);
  }
  return next as unknown as WikiRecords;
}

function change<T>(records: WikiRecords, edit: (tx: WikiTx) => T) {
  const { tx, changes } = startWikiTx(records);
  const result = edit(tx);
  return { records: apply(records, changes()), changes: changes(), result };
}

/** A with B and C in it, and D in B. */
function example() {
  return change(NOTHING, (tx) => {
    const a = addArticle(tx, { now, title: 'A' }).id;
    const b = addArticle(tx, { now, title: 'B', parentId: a }).id;
    const c = addArticle(tx, { now, title: 'C', parentId: a }).id;
    const d = addArticle(tx, { now, title: 'D', parentId: b }).id;
    return { a, b, c, d };
  });
}
const titles = (articles: readonly Article[] | undefined) => articles?.map(({ title }) => title);

describe('the tree of articles', () => {
  it('sorts, moves and never puts an article into itself', () => {
    const { records, result } = example();
    const { a, b, c, d } = result;
    const moved = change(records, (tx) => {
      expect(moveArticle(tx, a, d)).toBe(false);
      expect(moveArticle(tx, a, a)).toBe(false);
      expect(moveArticle(tx, c, a, b)).toBe(true);
      expect(moveArticle(tx, d, null, a)).toBe(true);
    }).records;
    const tree = articleTree(moved.articles);
    expect(titles(tree.get(null))).toEqual(['D', 'A']);
    expect(titles(tree.get(a))).toEqual(['C', 'B']);
    expect(titles(ancestorsOf(records.articles, d))).toEqual(['A', 'B']);
  });

  it('shows articles at the top when what they are in is gone or a loop', () => {
    const { records, result } = example();
    const broken = change(records, (tx) => {
      patch(tx, 'articles', result.a, { parentId: result.b });
      patch(tx, 'articles', result.c, { parentId: 'gone' });
    }).records;
    const tree = articleTree(broken.articles);
    const shown = [...tree.values()].flat();
    expect(new Set(titles(shown))).toEqual(new Set(['A', 'B', 'C', 'D']));
    expect(titles(tree.get(null))).toEqual(expect.arrayContaining(['A', 'B', 'C']));
  });

  it('deletes everything inside, and brings all of it back', () => {
    const { records, result } = example();
    const full = change(records, (tx) =>
      addDiagram(tx, {
        now,
        ownerType: 'article',
        ownerId: result.d,
        name: 'X',
        drawingId: 'drw_1',
      }),
    ).records;
    const deleted = change(full, (tx) => deleteArticle(tx, result.b));
    expect(titles([...deleted.records.articles.values()])).toEqual(['A', 'C']);
    expect(deleted.records.layers.size).toBe(0);
    expect(apply(deleted.records, revertWiki(deleted.records, deleted.changes))).toEqual(full);
  });

  it('keeps what was changed since when a step is undone', () => {
    const { records, result } = example();
    const renamed = change(records, (tx) => patch(tx, 'articles', result.a, { title: 'New' }));
    const later = change(renamed.records, (tx) =>
      patch(tx, 'articles', result.a, { updatedAt: '2027-02-01T00:00:00.000Z' }),
    ).records;
    const undone = apply(later, revertWiki(later, renamed.changes)).articles.get(result.a);
    expect(undone).toMatchObject({ title: 'A', updatedAt: '2027-02-01T00:00:00.000Z' });
  });
});

const block = (type: string, props: DocBlock['props'], text = ''): DocBlock => ({
  id: `${type}-${text}-${String(props.diagramId ?? '')}`,
  type,
  props,
  content: text ? [{ type: 'text', text, styles: {} }] : [],
  children: [],
});

it('numbers headings and knows the diagrams below each of them', () => {
  const sections = sectionsOf([
    block('heading', { level: 2 }, 'One'),
    block('heading', { level: 4 }, 'Deep'),
    block('diagram', { diagramId: 'dgm_1' }),
    block('heading', { level: 3 }, 'Less deep'),
    block('heading', { level: 2 }, 'Two'),
  ]);
  expect(sections.map(({ number, text }) => `${number} ${text}`)).toEqual([
    '1 One',
    '1.1 Deep',
    '1.2 Less deep',
    '2 Two',
  ]);
  expect(sections[1]!.diagramIds).toEqual(['dgm_1']);
});

it('finds a section with what is below it, also from a block within it', () => {
  const blocks = [
    block('heading', { level: 2 }, 'One'),
    block('heading', { level: 3 }, 'Deep'),
    block('paragraph', {}, 'Words'),
    block('heading', { level: 3 }, 'Also deep'),
    block('heading', { level: 2 }, 'Two'),
  ];
  const [one, deep, words] = blocks;
  expect(sectionBlocks(blocks, one!.id)).toEqual(blocks.slice(0, 4));
  expect(sectionBlocks(blocks, deep!.id)).toEqual(blocks.slice(1, 3));
  const folded = { ...block('toggleListItem', {}, 'Fold'), children: blocks };
  expect(sectionBlocks([folded], deep!.id)).toEqual(blocks.slice(1, 3));
  const sections = sectionsOf(blocks);
  expect(sectionWith(blocks, sections, words!.id)?.text).toBe('Deep');
  expect(sectionWith(blocks, sections, 'gone')?.text).toBe('One');
});

it('compares dates by the days of the user', () => {
  const today = new Date(2027, 0, 10, 9);
  const at = (day: number, hour = 12) => new Date(2027, 0, day, hour).toISOString();
  expect(matchesDate(at(10, 0), { type: 'last', days: 1 }, today)).toBe(true);
  expect(matchesDate(at(9, 23), { type: 'last', days: 1 }, today)).toBe(false);
  expect(matchesDate(at(4), { type: 'last', days: 7 }, today)).toBe(true);
  expect(matchesDate(at(3), { type: 'last', days: 7 }, today)).toBe(false);
  const range = { type: 'between', from: '2027-01-04', to: '2027-01-05' } as const;
  expect([3, 4, 5, 6].map((day) => matchesDate(at(day, 23), range, today))).toEqual([
    false,
    true,
    true,
    false,
  ]);
  expect(matchesDate(at(9), { ...range, to: null }, today)).toBe(true);
});

it('reads addresses of the Wiki, and no others', () => {
  expect(wikiLink('/articles/art_1?diagram=dgm_1#b%201')).toEqual({
    type: 'article',
    id: 'art_1',
    blockId: 'b 1',
  });
  expect(wikiLink('https://example.com/wiki/notes/not_1')).toEqual({ type: 'note', id: 'not_1' });
  expect(wikiLink('/concepts/cpt_1')).toBeNull();
});

it('takes nothing of another website for an article', () => {
  expect(wikiLink('https://example.com/articles/how-to-cache')).toBeNull();
  expect(wikiLink('/articles/art_1#100%')).toEqual({
    type: 'article',
    id: 'art_1',
    blockId: '100%',
  });
});

it('gives a pasted shape only links that lead somewhere in its new workspace', () => {
  expect(pastedLink('/notes/not_1', 'main')).toBeNull();
  expect(pastedLink('/articles/art_1#b', 'main')).toBe('/wiki/articles/art_1#b');
  expect(pastedLink('/articles/art_1#b', 'wiki')).toBe('/articles/art_1#b');
  expect(pastedLink('/concepts/cpt_1', 'wiki')).toBeNull();
  expect(pastedLink('https://example.com/articles/a', 'draft')).toBe(
    'https://example.com/articles/a',
  );
});

it('gives the boxes of a copy other notes, and changes nothing else', () => {
  const scene = {
    elements: [{ link: '/notes/not_1', text: '/notes/not_1' }, { link: '/articles/art_1' }],
  };
  expect(withNoteLinks(scene, () => 'not_2')).toEqual({
    elements: [{ link: '/notes/not_2', text: '/notes/not_1' }, { link: '/articles/art_1' }],
  });
});
