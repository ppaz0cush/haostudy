import { describe, expect, it } from 'vitest';
import type { JsonValue } from '../entities';
import { linksInDrawing } from '../document/links';
import {
  addChild,
  addSibling,
  branchesIn,
  changeMap,
  colorBelow,
  colorBranch,
  conceptBranches,
  copyBranch,
  createBranch,
  detachBranch,
  findBranch,
  fromOutline,
  moveBranch,
  parentOf,
  readMindmap,
  removeBranch,
  tonesOn,
  toOutline,
  wordsOnMindmap,
  writeMindmap,
  type Branch,
  type Mindmap,
} from '.';

/** "Cache: Redis (Sets, Hashes), Eviction" as branches that are called by their words. */
const branch = (id: string, ...children: Branch[]): Branch => ({ id, text: id, children });
const map = (...children: Branch[]): Mindmap => ({ root: branch('root', ...children), lines: [] });
const words = ({ root }: Mindmap) => toOutline(root);

describe('what is on a mindmap', () => {
  it('is nothing until somebody has written something', () => {
    expect(writeMindmap(readMindmap(null))).toBeNull();
  });

  it('is the same after it was stored, with everything about each branch', () => {
    const before = map(branch('a', branch('b')), branch('c'));
    Object.assign(before.root.children[0]!, { isFolded: true, tone: 'blue', side: 'left' });
    Object.assign(before.root.children[1]!, {
      isLoose: true,
      link: '/concepts/cpt_1',
      at: { x: 1.5, y: -2, side: 'right' },
    });
    Object.assign(before.root.children[1]!, { note: '- **Nhanh** 🚀' });
    const lines = [{ id: 'l', from: 'a', to: 'c', text: '→', note: 'Vì sao?' }];
    Object.assign(before, { isFree: true, lines });
    expect(readMindmap(writeMindmap(before))).toEqual(before);
  });

  it('keeps what only a later version knows', () => {
    const scene = {
      branches: [{ id: 'root', text: 'Cache', emoji: '🚀' }],
      lines: [],
      background: 'dots',
    };
    expect(writeMindmap(readMindmap(scene))).toEqual(scene);
  });

  it.each([
    ['what it was below is gone', [{ id: 'x', text: 'Kept', parent: 'gone' }]],
    [
      'two are below each other',
      [
        { id: 'x', text: 'Kept', parent: 'y' },
        { id: 'y', text: 'Also', parent: 'x' },
      ],
    ],
    ['it is below itself', [{ id: 'x', text: 'Kept', parent: 'x' }]],
  ])('loses no branch when %s', (_, broken) => {
    const branches = [{ id: 'root', text: 'Cache' }, ...broken] as JsonValue;
    const { root } = readMindmap({ branches });
    expect(branchesIn(root)).toHaveLength(broken.length + 1);
    expect(findBranch(root, 'x')).toMatchObject({ text: 'Kept' });
  });

  it('has its links where everybody looks for those of a drawing', () => {
    const linked = map({ ...branch('a'), link: '/concepts/cpt_redis' });
    expect(linksInDrawing(JSON.stringify(writeMindmap(linked)))).toEqual(['cpt_redis']);
    expect(conceptBranches(linked).get('cpt_redis')?.id).toBe('a');
  });

  it('has all of its words for the search, also those of notes and those that are folded away', () => {
    const folded = map({ ...branch('a', branch('Bộ nhớ đệm 🚀')), isFolded: true, note: 'RAM' });
    folded.lines.push({ id: 'l', from: 'a', to: 'root', text: 'vì sao?' });
    expect(wordsOnMindmap(folded)).toBe('root\na\nRAM\nBộ nhớ đệm 🚀\nvì sao?');
  });
});

describe('changing a mindmap', () => {
  it('gives each main branch the side with less on it', () => {
    const grown = changeMap(map(), (copy) => {
      for (const id of ['a', 'b', 'c']) addChild(copy, 'root', branch(id));
    });
    const [a, b, c] = grown.root.children;
    expect([a!.side, b!.side, c!.side]).toEqual(['right', 'left', 'right']);
  });

  it('puts a sibling right below, and opens what is folded for a child', () => {
    const next = changeMap(map({ ...branch('a', branch('1')), isFolded: true }), (copy) => {
      addSibling(copy, '1', branch('2'));
      addChild(copy, 'a', branch('3'));
    });
    expect(words(next)).toBe('- root\n  - a\n    - 1\n    - 2\n    - 3');
    expect(next.root.children[0]!.isFolded).toBeUndefined();
  });

  it('never puts a branch below itself, and never moves the middle', () => {
    const before = map(branch('a', branch('b')));
    const next = changeMap(before, (copy) => {
      moveBranch(copy, 'a', 'b');
      moveBranch(copy, 'root', 'a');
      moveBranch(copy, 'a', 'gone');
      removeBranch(copy, 'root');
    });
    expect(next).toEqual(before);
  });

  it('moves a branch with everything below it', () => {
    const next = changeMap(map(branch('a', branch('b', branch('c'))), branch('d')), (copy) =>
      moveBranch(copy, 'b', 'd'),
    );
    expect(words(next)).toBe('- root\n  - a\n  - d\n    - b\n      - c');
    expect(parentOf(next.root, 'b')?.id).toBe('d');
  });

  it('removes the lines of what was removed, and only those', () => {
    const before = map(branch('a', branch('b')), branch('c'));
    before.lines = [
      { id: '1', from: 'b', to: 'c', text: '' },
      { id: '2', from: 'root', to: 'c', text: '' },
    ];
    const next = changeMap(before, (copy) => removeBranch(copy, 'a'));
    expect(next.lines.map(({ id }) => id)).toEqual(['2']);
    expect(before.lines).toHaveLength(2);
  });

  it('keeps the lines of a branch that is moved or stands on its own', () => {
    const before = map(branch('a', branch('b')), branch('c'));
    before.lines = [{ id: '1', from: 'b', to: 'c', text: '' }];
    const next = changeMap(before, (copy) => {
      moveBranch(copy, 'b', 'c');
      detachBranch(copy, 'b');
    });
    expect(next.lines).toHaveLength(1);
    expect(next.root.children.at(-1)).toMatchObject({ id: 'b', isLoose: true });
  });

  it('copies a branch as something new', () => {
    const original = { ...branch('a', branch('b')), link: '/concepts/cpt_1', note: 'RAM' };
    const copy = copyBranch(original);
    expect(toOutline(copy)).toBe(toOutline(original));
    expect(copy).toMatchObject({ link: original.link, note: 'RAM' });
    expect(branchesIn(copy).some(({ id }) => id === 'a' || id === 'b')).toBe(false);
  });
});

describe('the colors of a map from before every branch had its own', () => {
  /** As it was stored then: only main branches say theirs, and "odd" was colored by hand, which was no box. */
  const old = map(
    {
      ...branch('a', branch('1', branch('11')), { ...branch('odd'), tone: 'pink' }),
      tone: 'green',
    },
    { ...branch('b'), tone: 'orange' },
  );
  const looksOf = (one: Mindmap) =>
    Object.fromEntries(
      [...tonesOn(one)].map(([id, tone]) => [
        id,
        findBranch(one.root, id)!.isBoxed ? `${tone} box` : tone,
      ]),
    );
  const LOOKS = {
    root: 'blue',
    a: 'green',
    1: 'green',
    11: 'green',
    odd: 'pink',
    b: 'orange',
  };
  const after = (change: (copy: Mindmap) => void) => looksOf(changeMap(old, change));

  it('are as they were, and another color changes only the one that gets it', () => {
    expect(looksOf(old)).toEqual(LOOKS);
    expect(after((copy) => colorBranch(copy, 'a', 'red'))).toEqual({ ...LOOKS, a: 'red' });
    expect(after((copy) => colorBranch(copy, 'root', 'amber'))).toEqual({
      ...LOOKS,
      root: 'amber',
    });
    expect(after((copy) => colorBranch(copy, '1', 'red'))).toEqual({ ...LOOKS, 1: 'red box' });
    expect(after((copy) => colorBelow(copy, 'a'))).toEqual({ ...LOOKS, odd: 'green' });
  });

  it('go along when something is moved', () => {
    expect(after((copy) => moveBranch(copy, '1', 'b'))).toEqual(LOOKS);
    expect(after((copy) => moveBranch(copy, '1', 'root'))).toEqual(LOOKS);
    expect(after((copy) => detachBranch(copy, '1'))).toEqual(LOOKS);
    // It had a box as a main branch.
    expect(after((copy) => moveBranch(copy, 'b', 'a'))).toEqual({ ...LOOKS, b: 'orange box' });
  });
});

describe('a list from another program', () => {
  it.each([
    ['with spaces', '- Cache\n  - Redis\n    - Sets\n  - TTL\n- Queue'],
    ['with tabs', 'Cache\n\tRedis\n\t\tSets\n\tTTL\nQueue'],
    ['with other bullets', '1. Cache\r\n   • Redis\r\n      * Sets\r\n   • TTL\r\n2. Queue'],
    [
      'with tasks and empty lines',
      '- [ ] Cache\n\n    - [x] Redis\n        - Sets\n    - TTL\n\n- Queue',
    ],
  ])('becomes branches %s', (_, text) => {
    expect(
      fromOutline(text)
        .map((one) => toOutline(one))
        .join('\n'),
    ).toBe('- Cache\n  - Redis\n    - Sets\n  - TTL\n- Queue');
  });

  it('is not misunderstood when words begin like a bullet', () => {
    expect(fromOutline('-5 °C\n2.5 GB\n*nix').map(({ text }) => text)).toEqual([
      '-5 °C',
      '2.5 GB',
      '*nix',
    ]);
  });

  it('has nothing in it when there is nothing', () => {
    expect(fromOutline(' \n\n')).toEqual([]);
    expect(createBranch().text).toBe('');
  });
});
