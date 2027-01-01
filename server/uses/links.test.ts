import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { conceptLinksIn, conceptsOnDrawing, type DocBlock } from '@/domain';
import { conceptsIn } from './links';

/**
 * Which concepts a page or a drawing leads to is asked in two places: the app reads it (`conceptLinksIn`), and the database takes the stored JSON apart. He sees the answer of one
 * under "Appears in", and the other one decides what goes along when he deletes something. So they have to be the same, whatever he writes.
 */

/** The same numbers in every run, so that a failure can be repeated. */
let last = 1;
const below = (limit: number): number => (last = (last * 48_271) % 2_147_483_647) % limit;
const pick = <T>(items: readonly T[]): T => items[below(items.length)]!;
const many = <T>(make: () => T, limit: number): T[] => Array.from({ length: below(limit) }, make);

const WEBSITES = ['', '', '', 'https://study.example', 'http://localhost:5180', 'https://', '//a'];
const SPACES = ['', '', '/tech', '/life', '/render', '/main', '/technology', '/tech/life'];
const PATHS = ['/concepts/', '/concepts/', '/concepts/', '/concepts', '/folders/', '/Concepts/'];
const IDS = ['cpt_1', 'cpt_2', 'cpt_a-b_C', 'cpt_3.', 'cpt_4é', 'cpt 5', '', 'cpt_6/more'];
const ENDS = [
  '',
  '',
  '',
  '?drawing=drw_1',
  '#blk_1',
  '?q=a b"c\\',
  '#"',
  '?note=/concepts/cpt_9',
  '/',
];
const address = () => [WEBSITES, SPACES, PATHS, IDS, ENDS].map((parts) => pick(parts)).join('');

const WORDS = [
  'bộ nhớ',
  '🧠',
  '"',
  '\\',
  '\\"',
  '\n',
  '\u0001',
  '\u0002',
  '[',
  '](',
  ')',
  '","href":"',
  '{"note":"',
  "'",
];
const note = () =>
  many(
    () =>
      pick([
        () => pick(WORDS),
        () => `[${pick(WORDS)}](${address()})`,
        () => `${address()}${pick(['', ' ', '.', ':', ', ', ')'])}`,
      ])(),
    6,
  ).join(pick(['', ' ']));

const text = () => ({
  type: 'text',
  text: pick([pick(WORDS), address(), note()]),
  styles: below(3) === 0 ? { note: note() } : {},
});
const inline = () =>
  below(2) === 0 ? text() : { type: 'link', href: address(), content: many(text, 3) };

const block = (deep = 0): DocBlock =>
  ({
    id: `blk_${below(1_000_000)}`,
    type: pick(['paragraph', 'question', 'table']),
    props: {
      ...(below(4) === 0 && { href: address() }),
      ...(below(4) === 0 && { note: note() }),
      ...(below(4) === 0 && { caption: address() }),
    },
    content:
      below(4) === 0
        ? { type: 'tableContent', rows: many(() => ({ cells: many(() => many(inline, 3), 3) }), 3) }
        : many(inline, 4),
    children: deep < 2 ? many(() => block(deep + 1), 3) : [],
  }) as unknown as DocBlock;

const shape = (): object => ({
  id: `n${below(1000)}`,
  text: note(),
  ...(below(2) === 0 && { link: pick([address(), null]) }),
  ...(below(3) === 0 && { note: note() }),
  ...(below(4) === 0 && { customData: { note: note(), link: address() } }),
});

async function askDatabase(values: readonly unknown[], name: 'href' | 'link'): Promise<string[][]> {
  const { results } = await env.DB.prepare(
    `SELECT ${conceptsIn('json(g.value)', name)} AS ids FROM json_each(?1) g ORDER BY g.key`,
  )
    .bind(JSON.stringify(values))
    .all<{ ids: string }>();
  return results.map(({ ids }) => (JSON.parse(ids) as string[]).toSorted());
}

/** 400 of them pass as well. */
const ROUNDS = 20;

it('finds the same concepts in a page and on a drawing as the app, whatever is written there', async () => {
  let found = 0;
  for (let round = 1; round <= ROUNDS; round++) {
    last = round * 7919 + 1;
    const pages = Array.from({ length: 50 }, () => many(block, 5));
    const drawings = Array.from({ length: 50 }, () => ({
      format: 'x',
      scene: { all: many(shape, 6) },
    }));
    const inPages = await askDatabase(pages, 'href');
    const onDrawings = await askDatabase(drawings, 'link');
    for (const [index, page] of pages.entries()) {
      const ids = [...new Set(conceptLinksIn(page).map(({ conceptId }) => conceptId))].toSorted();
      expect(inPages[index], JSON.stringify(page, null, 1)).toEqual(ids);
      found += ids.length;
    }
    for (const [index, drawing] of drawings.entries()) {
      const ids = conceptsOnDrawing(drawing).toSorted();
      expect(onDrawings[index], JSON.stringify(drawing, null, 1)).toEqual(ids);
      found += ids.length;
    }
  }
  expect(found).toBeGreaterThan(ROUNDS * 50);
});
