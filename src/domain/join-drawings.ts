import {
  EMPTY_DRAWING,
  GRAPH_FORMAT,
  MINDMAP_FORMAT,
  type DrawingContent,
  type JsonValue,
} from './entities';
import { readElements, wordsOnScene } from './excalidraw';
import { readGraph, wordsOnGraph } from './graph';
import { readMindmap, wordsOnMindmap } from './mindmap';
import { isSame } from './same';

/** All kinds store lists of things with ids, so they can be joined in the same way. */
const WORDS: Readonly<Record<string, (scene: JsonValue) => string>> = {
  [GRAPH_FORMAT]: (scene) => wordsOnGraph(readGraph(scene)),
  [MINDMAP_FORMAT]: (scene) => wordsOnMindmap(readMindmap(scene)),
  [EMPTY_DRAWING.format]: (scene) => wordsOnScene(readElements(scene)),
};

interface Joined {
  content: DrawingContent;
  /** False when both have changed the same thing: then it is as in `first`, and only the user can say whether that is right. */
  isComplete: boolean;
}

/**
 * One drawing with what was drawn in two places since `base`. Where both have changed the same thing, `first` counts. What one has removed stays when the other one has changed
 * it or needs it. Null for a kind of drawing that this version does not know.
 */
export function joinDrawings(
  base: DrawingContent,
  first: DrawingContent,
  second: DrawingContent,
): Joined | null {
  const { format, formatVersion } = first;
  const wordsOf = WORDS[format];
  // A new drawing has another version until something is drawn.
  const isOneKind =
    base.format === format && second.format === format && second.formatVersion === formatVersion;
  if (!wordsOf || !isOneKind) return null;
  const { scene: all, isComplete } = joinScenes(
    (base.scene ?? undefined) as Fields | undefined,
    (first.scene ?? emptied(second.scene)) as Fields,
    (second.scene ?? emptied(first.scene)) as Fields,
  );
  const scene = thingsIn(all).size > 0 ? (all as JsonValue) : null;
  const files = { ...second.files, ...first.files };
  const content = { format, formatVersion, scene, files, plainText: wordsOf(scene) };
  return { content, isComplete };
}

type Value = JsonValue | undefined;
type Fields = { readonly [name: string]: JsonValue };
type Thing = Fields & { readonly id: string };
type Things = ReadonlyMap<string, Thing>;

const isFields = (value: Value): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isThing = (value: JsonValue): value is Thing =>
  isFields(value) && typeof value.id === 'string';
const isText = (value: JsonValue): value is string => typeof value === 'string';

/** What is missing counts as a list with nothing in it. Null when one of them is something else. */
function asListsOf<T extends JsonValue>(
  values: readonly Value[],
  isOne: (item: JsonValue) => item is T,
): T[][] | null {
  const lists = values.map((value) => value ?? []);
  return lists.every((list): list is T[] => Array.isArray(list) && list.every(isOne))
    ? lists
    : null;
}

/** The same drawing after everything on it was removed. */
const emptied = (scene: JsonValue): Fields =>
  Object.fromEntries(
    Object.entries(isFields(scene) ? scene : {}).map(([name, value]) => [
      name,
      Array.isArray(value) ? [] : value,
    ]),
  );

/** Nodes, arrows and frames are in lists of their own, and lead to each other. */
const thingsIn = (scene: Value): Things =>
  new Map(
    Object.values(isFields(scene) ? scene : {})
      .flatMap((list) => (Array.isArray(list) ? list.filter(isThing) : []))
      .map((thing) => [thing.id, thing]),
  );

/**
 * What Excalidraw notes about an element for itself. It gives all of them new ones only by opening a drawing, so they do not say that anything was drawn. Its order is that of the
 * list, which the `index` only repeats.
 */
const NOTED = ['version', 'versionNonce', 'updated', 'index'];
const drawnOf = (thing: Thing): Thing =>
  Object.fromEntries(Object.entries(thing).filter(([name]) => !NOTED.includes(name))) as Thing;
/** It also writes nothing now as null and now as an empty list. */
const saysNothing = (value: JsonValue): boolean =>
  value === null || (Array.isArray(value) && value.length === 0);
const isDrawnAlike = (a: Thing, b: Thing | undefined): boolean => {
  const meantBy = (thing: Thing) =>
    Object.fromEntries(Object.entries(drawnOf(thing)).filter(([, value]) => !saysNothing(value)));
  return isSame(a, b) || (b !== undefined && isSame(meantBy(a), meantBy(b)));
};
const versionOf = ({ version }: Thing): number => (typeof version === 'number' ? version : 0);

/** Where a branch of a mindmap belongs. */
const BRANCHING = ['parent', 'isLoose', 'side', 'at'];
/**
 * What only makes sense together: half of each would be a place that nobody has chosen. And with `isNamed`, the name of the concept is read instead of the text, so words of his
 * own would be lost.
 */
const TOGETHER = [
  ['x', 'y', 'width', 'height', 'angle', 'points'],
  ['text', 'originalText', 'link', 'isNamed'],
  BRANCHING,
];

const fieldsOf = (thing: Thing | undefined, names: readonly string[]) =>
  names.map((name) => thing?.[name] ?? null);

/** Whether a branch is somewhere else now. */
const hasBranched = (base: Things, after: Things): boolean =>
  [...base].some(([id, before]) => {
    const now = after.get(id);
    return now && !isSame(fieldsOf(now, BRANCHING), fieldsOf(before, BRANCHING));
  });

/**
 * What one has removed, and the other one has changed or uses. What belongs to it comes back as well, in both directions: the words in a shape, the arrows at a node, and the
 * branches above and below one.
 */
function findNeeded(base: Things, first: Things, second: Things): Set<string> {
  const needed = new Set<string>();
  const removed = [...base.keys()]
    .filter((id) => !(first.has(id) && second.has(id)))
    .flatMap((id) => first.get(id) ?? second.get(id) ?? []);
  const leadsTo = (thing: Thing, id: string) => JSON.stringify(thing).includes(JSON.stringify(id));
  for (const [side, other] of [
    [first, second],
    [second, first],
  ] as const) {
    const gone = [...base.keys()].filter((id) => !side.has(id) && other.has(id));
    if (gone.length === 0) continue;
    const written = JSON.stringify(
      [...other.values()].filter((thing) => !isDrawnAlike(thing, base.get(thing.id))),
    );
    for (const id of gone) if (written.includes(JSON.stringify(id))) needed.add(id);
  }
  for (const id of needed) {
    const thing = first.get(id) ?? second.get(id)!;
    for (const one of removed) {
      if (!needed.has(one.id) && (leadsTo(one, id) || leadsTo(thing, one.id))) needed.add(one.id);
    }
  }
  return needed;
}

function joinScenes(
  base: Fields | undefined,
  first: Fields,
  second: Fields,
): { scene: Fields; isComplete: boolean } {
  const things = [thingsIn(base), thingsIn(first), thingsIn(second)] as const;
  const needed = findNeeded(...things);
  // Each can have put a branch below one that the other has put below it. So all of them are where the first one has them.
  const isTwoTrees = hasBranched(things[0], things[1]) && hasBranched(things[0], things[2]);
  let isComplete = needed.size === 0 && !isTwoTrees;

  function join(before: Value, a: Value, b: Value): Value {
    if (isSame(a, b)) return a;
    const lists = asListsOf([before, a, b], isThing);
    // Also when only one has changed this list, because something in another one can need what he has removed from it.
    if (lists && needed.size > 0) return joinThings(...(lists as [Thing[], Thing[], Thing[]]));
    if (isSame(before, b)) return a;
    if (isSame(before, a)) return b;
    const texts = asListsOf([before, a, b], isText);
    if (texts) return joinTexts(...(texts as [string[], string[], string[]]));
    if (lists) return joinThings(...(lists as [Thing[], Thing[], Thing[]]));
    if (isFields(a) && isFields(b)) return joinFields(isFields(before) ? before : {}, a, b);
    isComplete = false;
    return a;
  }

  function joinFields(before: Fields, a: Fields, b: Fields): Fields {
    const names = new Set([...Object.keys(a), ...Object.keys(b)]);
    return Object.fromEntries(
      [...names].flatMap((name) => {
        const value = join(before[name], a[name], b[name]);
        return value === undefined ? [] : [[name, value]];
      }),
    );
  }

  /** In the order of the one who has changed it, with what is new from the other one behind what it was behind there. */
  function joinThings(
    before: readonly Thing[],
    a: readonly Thing[],
    b: readonly Thing[],
  ): JsonValue {
    const byId = (list: readonly Thing[]): Things =>
      new Map(list.map((thing) => [thing.id, thing]));
    const [all, here, there] = [byId(before), byId(a), byId(b)];
    const order = (list: readonly Thing[]) =>
      list.flatMap(({ id }) => (all.has(id) && here.has(id) && there.has(id) ? [id] : []));
    const [orderBefore, orderHere, orderThere] = [order(before), order(a), order(b)];
    const isReordered = !isSame(orderHere, orderBefore);
    if (isReordered && !isSame(orderThere, orderBefore) && !isSame(orderHere, orderThere)) {
      isComplete = false;
    }
    const [leading, other] = isReordered ? [a, b] : [b, a];
    const ids = leading.map(({ id }) => id);
    for (const [index, { id }] of other.entries()) {
      if (ids.includes(id)) continue;
      const previous = other[index - 1]?.id;
      ids.splice(previous === undefined ? 0 : ids.indexOf(previous) + 1, 0, id);
    }
    return ids
      .filter((id) => !all.has(id) || (here.has(id) && there.has(id)) || needed.has(id))
      .map((id) => joinThing(all.get(id), here.get(id), there.get(id)));
  }

  function joinThing(before: Thing | undefined, a: Thing | undefined, b: Thing | undefined): Thing {
    if (!a || !b) return (a ?? b)!;
    const newer = versionOf(b) > versionOf(a) ? b : a;
    if (isDrawnAlike(a, b)) return newer;
    const isBranch = isTwoTrees && before !== undefined;
    if (isDrawnAlike(b, before)) return a;
    if (isDrawnAlike(a, before) && !isBranch) return b;
    let theirs = drawnOf(b);
    for (const names of TOGETHER) {
      const [was, here, there] = [before, a, b].map((thing) => fieldsOf(thing, names));
      const isBoth = !isSame(here, was) && !isSame(there, was) && !isSame(here, there);
      if (!isBoth && !(isBranch && names === BRANCHING)) continue;
      if (isBoth) isComplete = false;
      theirs = withFieldsOf(theirs, a, names);
    }
    const joined = joinFields(before ? drawnOf(before) : {}, drawnOf(a), theirs);
    const noted = Object.fromEntries(
      NOTED.flatMap((name) => (name in newer ? [[name, newer[name]!]] : [])),
    );
    // A canvas that is open notices only what has a higher one.
    const version = 'version' in newer && { version: versionOf(newer) + 1 };
    return { ...joined, ...noted, ...version } as Thing;
  }

  return { scene: joinFields(base ?? {}, first, second), isComplete };
}

/** What both have, and what one of them has added. */
function joinTexts(before: readonly string[], a: readonly string[], b: readonly string[]) {
  const stays = (item: string) => !before.includes(item) || (a.includes(item) && b.includes(item));
  return [...new Set([...a, ...b])].filter(stays);
}

function withFieldsOf(thing: Thing, other: Thing, names: readonly string[]): Thing {
  const rest = Object.entries(thing).filter(([name]) => !names.includes(name));
  const own = names.flatMap((name) => (name in other ? [[name, other[name]!] as const] : []));
  return Object.fromEntries([...rest, ...own]) as Thing;
}
