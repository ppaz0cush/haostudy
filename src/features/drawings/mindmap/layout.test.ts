import { describe, expect, it } from 'vitest';
import { branchesIn, changeMap, findBranch, type Branch, type Mindmap } from '@/domain';
import {
  curveBetween,
  findRoom,
  freeze,
  layout,
  shiftBranch,
  sortMap,
  type Look,
  type PlacedBranch,
} from './layout';

const look: Look = {
  measure: (text, size) => text.length * size * 0.55,
  wordsOf: ({ text }) => text,
  isMarked: ({ link }) => link !== undefined,
  labels: new Map(),
};

const branch = (id: string, ...children: Branch[]): Branch => ({ id, text: id, children });
const on = (side: 'left' | 'right', one: Branch): Branch => ({ ...one, side });
const example = (): Mindmap => ({
  root: branch(
    'root',
    on('right', branch('a', branch('a1'), branch('a2', branch('a21')))),
    on('right', branch('b', branch('b1'))),
    on('left', branch('c', branch('c1'), branch('c2'))),
  ),
  lines: [],
});

const placesOf = (map: Mindmap, used = look) =>
  new Map(layout(map, used).map((item) => [item.branch.id, item]));
const corners = (map: Mindmap) =>
  Object.fromEntries([...placesOf(map)].map(([id, { x, y }]) => [id, [x, y]]));
const overlaps = (map: Mindmap) => {
  const all = layout(map, look);
  const isOver = (a: PlacedBranch, b: PlacedBranch) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  return all.flatMap((a, index) =>
    all.slice(index + 1).flatMap((b) => (isOver(a, b) ? [`${a.branch.id} ${b.branch.id}`] : [])),
  );
};

describe('a map that arranges itself', () => {
  it('puts branches on their side, in the middle of what is below them, and none over another', () => {
    const places = placesOf(example());
    const middle = (id: string) => places.get(id)!.y + places.get(id)!.height / 2;
    expect(places.get('a')!.x).toBeGreaterThan(places.get('root')!.x);
    expect(places.get('c')!.x).toBeLessThan(places.get('root')!.x);
    expect(middle('c')).toBeCloseTo((middle('c1') + middle('c2')) / 2);
    expect(overlaps(example())).toEqual([]);
  });

  it('shows nothing of what is folded away, and gives the room to others', () => {
    const map = example();
    findBranch(map.root, 'a')!.isFolded = true;
    expect([...placesOf(map).keys()]).toEqual(['root', 'a', 'b', 'b1', 'c', 'c1', 'c2']);
  });

  it('breaks long words and texts, and loses no letter', () => {
    const text = `${'x'.repeat(200)} 🚀🚀 và một câu tiếng Việt dài hơn nhiều so với một dòng\n\nEnd`;
    const map = { root: branch('root', { ...branch('long'), text }), lines: [] };
    const { lines, width } = placesOf(map).get('long')!;
    expect(lines.length).toBeGreaterThan(5);
    expect(width).toBeLessThan(300);
    expect(lines.join('').replaceAll(' ', '')).toBe(text.replace(/\s/g, ''));
  });

  it('leaves room for what stands on a line', () => {
    const labels = new Map([['a1', 'is an alternative to']]);
    const near = placesOf(example());
    const far = placesOf(example(), { ...look, labels });
    expect(far.get('a1')!.x).toBeGreaterThan(near.get('a1')!.x);
    expect(far.get('b1')!.x).toBe(near.get('b1')!.x);
  });
});

describe('a map where everything has its place', () => {
  const free = () => changeMap(example(), (copy) => freeze(copy, look));

  it('looks as before', () => expect(corners(free())).toEqual(corners(example())));

  it('moves a branch with what is below it, and nothing else', () => {
    const before = corners(free());
    const after = corners(
      changeMap(free(), (copy) => shiftBranch(copy, 'a2', { dx: 30, dy: 200 }, look)),
    );
    const moved = Object.keys(before).filter((id) => String(before[id]) !== String(after[id]));
    expect(moved).toEqual(['a2', 'a21']);
    expect(after['a21']![1]! - before['a21']![1]!).toBeCloseTo(200);
  });

  it('moves the middle alone', () => {
    const moved = changeMap(free(), (copy) => shiftBranch(copy, 'root', { dx: 5, dy: 9 }, look));
    const [before, after] = [corners(free()), corners(moved)];
    expect(after['root']).toEqual([before['root']![0]! + 5, before['root']![1]! + 9]);
    expect({ ...after, root: null }).toEqual({ ...before, root: null });
  });

  it('turns a branch around that comes to the other side', () => {
    const moved = placesOf(
      changeMap(free(), (copy) => shiftBranch(copy, 'a', { dx: -400, dy: 0 }, look)),
    );
    expect(moved.get('a')!.side).toBe('left');
    expect(moved.get('a2')!.x).toBeLessThan(moved.get('a')!.x);
    expect(moved.get('a21')!.x).toBeLessThan(moved.get('a2')!.x);
  });

  it('finds room for something new, and moves nothing for it', () => {
    let map = free();
    const before = corners(map);
    for (let count = 0; count < 12; count++) {
      map = changeMap(map, (copy) => {
        findBranch(copy.root, 'a')!.children.push(branch(`new${count}`));
        findRoom(copy, `new${count}`, look);
      });
    }
    expect(corners(map)).toMatchObject(before);
    expect(overlaps(map)).toEqual([]);
  });

  it('is tidy again after sorting, in the order that everything had', () => {
    const map = changeMap(free(), (copy) => {
      shiftBranch(copy, 'a', { dx: 40, dy: 500 }, look);
      shiftBranch(copy, 'b', { dx: -600, dy: -80 }, look);
      sortMap(copy, look);
    });
    expect(map.isFree).toBeUndefined();
    expect(branchesIn(map.root).some(({ at }) => at)).toBe(false);
    expect(map.root.children.map(({ id, side }) => [id, side])).toEqual([
      ['b', 'left'],
      ['c', 'left'],
      ['a', 'right'],
    ]);
    expect(overlaps(map)).toEqual([]);
    expect(corners(changeMap(map, (copy) => sortMap(copy, look)))).toEqual(corners(map));
  });

  it('keeps what stands on its own visible after sorting', () => {
    const map = changeMap(free(), (copy) => {
      copy.root.children.push({ ...branch('loose', branch('under')), isLoose: true });
      sortMap(copy, look);
    });
    expect([...placesOf(map).keys()]).toEqual(expect.arrayContaining(['loose', 'under']));
    expect(overlaps(map)).toEqual([]);
  });
});

it('reaches a branch from the side, or from below when it stands there', () => {
  const at = (x: number, y: number) => ({ x, y, width: 100, height: 20, depth: 1 }) as PlacedBranch;
  expect(curveBetween(at(0, 0), at(200, 50)).path).toMatch(/^M100,10 .* 200,60$/);
  expect(curveBetween(at(0, 0), at(20, 90)).path).toMatch(/^M50,20 .* 70,90$/);
});
