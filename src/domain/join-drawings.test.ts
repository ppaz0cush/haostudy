import { expect, it } from 'vitest';
import { GRAPH_FORMAT, joinDrawings, MINDMAP_FORMAT, type DrawingContent, type JsonValue } from '.';

/**
 * Two computers that draw in the same drawing without knowing of each other, with random things. What both have drawn has to be there afterwards. Where both have changed the same thing, the join
 * says so (`isComplete`), and the app keeps the other version as well.
 */
type Thing = { id: string; [name: string]: JsonValue | undefined };
type Lists = Record<string, Thing[]>;

/** The same numbers in every run, so that a failure can be repeated. */
let last = 1;
const below = (limit: number): number => (last = (last * 48_271) % 2_147_483_647) % limit;
const pick = <T>(items: readonly T[]): T | undefined => items[below(Math.max(items.length, 1))];

const isGone = (thing: Thing, ids: ReadonlySet<string>) =>
  [thing.id, thing.from, thing.to].some((id) => ids.has(id as string));
/** A branch goes with everything below it. */
function withBelow(branches: readonly Thing[], id: string): Set<string> {
  const ids = new Set([id]);
  for (let known = 0; known < ids.size;) {
    known = ids.size;
    for (const { id: one, parent } of branches) if (ids.has(parent as string)) ids.add(one);
  }
  return ids;
}

/** One thing that somebody does. `words` are only his. Returns the drawing after it. */
function draw(format: string, lists: Lists, words: string): Lists {
  const isMap = format === MINDMAP_FORMAT;
  const main = isMap ? 'branches' : 'nodes';
  const arrows = isMap ? 'lines' : 'arrows';
  const nodes = lists[main]!;
  const one = pick(isMap ? nodes.slice(1) : nodes);
  const change = (list: string, id: string | undefined, patch: object): Lists => ({
    ...lists,
    [list]: lists[list]!.map((thing) => (thing.id === id ? { ...thing, ...patch } : thing)),
  });
  const add = (list: string, thing: object): Lists => ({
    ...lists,
    [list]: [...lists[list]!, { id: `new ${words}`, ...thing }],
  });
  const actions: (() => Lists)[] = [
    () =>
      add(main, {
        text: words,
        ...(isMap
          ? { parent: pick(nodes)!.id }
          : { x: below(900), y: below(900), width: 120, height: 40, shape: 'rounded' }),
      }),
    () => change(main, one?.id, { text: words }),
    () => change(main, one?.id, { note: words }),
    () => change(main, one?.id, isMap ? { tone: 'red' } : { x: below(900), y: below(900) }),
    () => (one ? add(arrows, { from: one.id, to: pick(nodes)!.id, text: words }) : lists),
    () => change(arrows, pick(lists[arrows]!)?.id, { text: words }),
    () => {
      if (!one) return lists;
      const ids = isMap ? withBelow(nodes, one.id) : new Set([one.id]);
      return Object.fromEntries(
        Object.entries(lists).map(([name, things]) => [
          name,
          things.filter((thing) => !isGone(thing, ids)),
        ]),
      );
    },
    () => {
      const to = pick(nodes);
      if (!isMap || !one || !to || withBelow(nodes, one.id).has(to.id)) return lists;
      return change(main, one.id, { parent: to.id });
    },
  ];
  return pick(actions)!();
}

const contentOf = (format: string, lists: Lists): DrawingContent => ({
  format,
  formatVersion: 1,
  scene: lists as JsonValue,
  files: {},
  plainText: '',
});
const listsOf = ({ scene }: DrawingContent) => (scene ?? {}) as unknown as Lists;
const thingsOf = (content: DrawingContent) =>
  Object.values(listsOf(content)).flatMap((list) => (Array.isArray(list) ? list : []));
/** In any order, because each of them puts what is new from the other one where it stands there. */
const show = (content: DrawingContent) =>
  thingsOf(content)
    .map((thing) => JSON.stringify(Object.entries(thing).toSorted(([a], [b]) => (a < b ? -1 : 1))))
    .toSorted();

/** The texts and notes that somebody has written since, as far as he still has them. */
const writtenBy = (who: string, content: DrawingContent): string[] =>
  thingsOf(content)
    .flatMap(({ text, note }) => [text, note])
    .filter((words): words is string => typeof words === 'string' && words.startsWith(`${who} `));

it.each([GRAPH_FORMAT, MINDMAP_FORMAT])('%s: nothing that either has drawn is lost', (format) => {
  const rounds = Number(process.env.ROUNDS ?? 3000);
  let complete = 0;
  for (let seed = 1; seed <= rounds; seed++) {
    last = seed * 7919 + 1;
    const beginning: Lists =
      format === MINDMAP_FORMAT
        ? { branches: [{ id: 'root', text: 'Ở giữa' }], lines: [] }
        : { nodes: [], arrows: [], frames: [] };
    const go = (from: Lists, who: string, steps: number) => {
      let lists = from;
      for (let step = 0; step < steps; step++) lists = draw(format, lists, `${who} ${step}`);
      return lists;
    };
    const start = go(beginning, 'before', 12);
    const [base, a, b] = [start, go(start, 'a', 1 + below(4)), go(start, 'b', 1 + below(4))].map(
      (lists) => contentOf(format, lists),
    ) as [DrawingContent, DrawingContent, DrawingContent];
    const joined = joinDrawings(base, a, b)!;
    const where = JSON.stringify(
      { seed, base: base.scene, a: a.scene, b: b.scene, joined },
      null,
      1,
    );

    const words = [...writtenBy('a', joined.content), ...writtenBy('b', joined.content)];
    for (const one of writtenBy('a', a)) expect(words, one + where).toContain(one);
    if (joined.isComplete) {
      complete += 1;
      for (const one of writtenBy('b', b)) expect(words, one + where).toContain(one);
      // Whoever joins first, it is the same drawing.
      expect(show(joinDrawings(base, b, a)!.content), where).toEqual(show(joined.content));
    }
    for (const one of words) expect(joined.content.plainText, where).toContain(one);

    const [inA, inB, now] = [a, b, joined.content].map(
      (content) => new Map(thingsOf(content).map((thing) => [thing.id, thing])),
    ) as [Map<string, Thing>, Map<string, Thing>, Map<string, Thing>];
    for (const thing of thingsOf(base)) {
      const [one, other] = [inA.get(thing.id), inB.get(thing.id)];
      // What one of them has removed is only there when the other one needs it, which is never complete.
      if (one && other) expect(now.has(thing.id), thing.id + where).toBe(true);
      else if ((!one && !other) || joined.isComplete) {
        expect(now.has(thing.id), thing.id + where).toBe(false);
      }
    }
    for (const { from, to, parent } of now.values()) {
      for (const end of [from, to, parent]) {
        if (typeof end === 'string') expect(now.has(end), end + where).toBe(true);
      }
    }
    // Every branch still leads to the one in the middle.
    for (const { id } of now.values()) {
      const path = new Set<string>();
      for (let at: string | undefined = id; at; at = now.get(at)?.parent as string | undefined) {
        expect(path.has(at), at + where).toBe(false);
        path.add(at);
      }
    }
    // The second time there is nothing to join.
    expect(joinDrawings(a, joined.content, a)!.content.scene, where).toEqual(joined.content.scene);
  }
  expect(complete / rounds).toBeGreaterThan(0.5);
});
