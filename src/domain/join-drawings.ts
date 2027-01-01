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

/**
 * One drawing with what was drawn here and somewhere else since `base`. Null when both have changed the same thing differently, or one has removed what the other one needs: then
 * only the user can decide.
 */
export function joinDrawings(
  base: DrawingContent,
  mine: DrawingContent,
  theirs: DrawingContent,
): DrawingContent | null {
  const { format, formatVersion } = mine;
  const wordsOf = WORDS[format];
  const isOneKind = [base, theirs].every(
    (one) => one.format === format && one.formatVersion === formatVersion,
  );
  // Whoever has removed everything did not mean what was added there.
  if (!wordsOf || !isOneKind || mine.scene === null || theirs.scene === null) return null;
  try {
    const [before, here, there] = [base.scene, mine.scene, theirs.scene].map(thingsIn);
    rejectLostEnds(before!, here!, there!);
    rejectLostEnds(before!, there!, here!);
    // Each can have put a branch below one that the other has put below it.
    if (hasMoved(before!, here!) && hasMoved(before!, there!)) return null;
    const joined = join(base.scene ?? undefined, mine.scene, theirs.scene);
    const scene = thingsIn(joined).size > 0 ? joined : null;
    const files = { ...theirs.files, ...mine.files };
    return { format, formatVersion, scene, files, plainText: wordsOf(scene) };
  } catch (error) {
    if (error instanceof Collision) return null;
    throw error;
  }
}

class Collision extends Error {}

type Value = JsonValue | undefined;
type Fields = { readonly [name: string]: JsonValue };
type Thing = Fields & { readonly id: string };

const isFields = (value: Value): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isListOf = <T extends JsonValue>(
  value: Value,
  isOne: (item: JsonValue) => item is T,
): value is T[] => value === undefined || (Array.isArray(value) && value.every(isOne));
const isThing = (value: JsonValue): value is Thing =>
  isFields(value) && typeof value.id === 'string';
const isText = (value: JsonValue): value is string => typeof value === 'string';

function join<T extends Value>(base: Value, mine: T, theirs: T): T {
  if (isSame(mine, theirs) || isSame(base, theirs)) return mine;
  if (isSame(base, mine)) return theirs;
  const all: Value[] = [base, mine, theirs];
  if (all.every((one) => isListOf(one, isText))) {
    const [before = [], here = [], there = []] = all as (string[] | undefined)[];
    const stays = (item: string) =>
      !before.includes(item) || (here.includes(item) && there.includes(item));
    return [...new Set([...here, ...there])].filter(stays) as unknown as T;
  }
  if (all.every((one) => isListOf(one, isThing))) {
    const [before = [], here = [], there = []] = all as (Thing[] | undefined)[];
    return joinThings(before, here, there) as unknown as T;
  }
  if (isFields(mine) && isFields(theirs)) {
    const before = isFields(base) ? base : {};
    const names = new Set([...Object.keys(mine), ...Object.keys(theirs)]);
    const fields = [...names].map(
      (name) => [name, join<Value>(before[name], mine[name], theirs[name])] as const,
    );
    return Object.fromEntries(fields.filter(([, value]) => value !== undefined)) as T;
  }
  throw new Collision();
}

/** In the order of the side that has changed it, with what is new from the other side behind what it was behind there. */
function joinThings(
  base: readonly Thing[],
  mine: readonly Thing[],
  theirs: readonly Thing[],
): Thing[] {
  const [before, here, there] = [base, mine, theirs].map(
    (list) => new Map(list.map((thing) => [thing.id, thing])),
  ) as [Map<string, Thing>, Map<string, Thing>, Map<string, Thing>];
  const order = (list: readonly Thing[]) =>
    list.flatMap(({ id }) => (before.has(id) && here.has(id) && there.has(id) ? [id] : []));
  const [orderBefore, orderHere, orderThere] = [order(base), order(mine), order(theirs)];
  const isReordered = !isSame(orderHere, orderBefore);
  if (isReordered && !isSame(orderThere, orderBefore) && !isSame(orderHere, orderThere)) {
    throw new Collision();
  }
  const [first, second] = isReordered ? [mine, theirs] : [theirs, mine];
  const ids = first.map(({ id }) => id);
  for (const [index, { id }] of second.entries()) {
    if (ids.includes(id)) continue;
    const previous = second[index - 1]?.id;
    ids.splice(previous === undefined ? 0 : ids.indexOf(previous) + 1, 0, id);
  }
  return ids
    .filter((id) => !before.has(id) || (here.has(id) && there.has(id)))
    .map((id) => joinThing(before.get(id), here.get(id), there.get(id)));
}

/** They say together what is read on it: with `isNamed`, the name of its concept is, and words of his own would be lost. */
const NAMING = ['text', 'link', 'isNamed'];

function joinThing(
  before: Thing | undefined,
  here: Thing | undefined,
  there: Thing | undefined,
): Thing {
  if (!here || !there) return (here ?? there)!;
  const isRenamed = (thing: Thing) => NAMING.some((name) => !isSame(thing[name], before?.[name]));
  const namingOf = (thing: Thing) => NAMING.map((name) => thing[name]);
  if (isRenamed(here) && isRenamed(there) && !isSame(namingOf(here), namingOf(there))) {
    throw new Collision();
  }
  return join(before, here, there);
}

type Things = ReadonlyMap<string, Thing>;

/** Nodes, arrows and frames are in lists of their own, and lead to each other. */
const thingsIn = (scene: JsonValue): Things =>
  new Map(
    Object.values(isFields(scene) ? scene : {})
      .flatMap((list) => (Array.isArray(list) ? list.filter(isThing) : []))
      .map((thing) => [thing.id, thing]),
  );

/** Whether a branch of a mindmap is below another one now, or has been taken off. */
const hasMoved = (before: Things, after: Things): boolean =>
  [...before].some(([id, { parent, isLoose }]) => {
    const now = after.get(id);
    return now && !isSame([now.parent, now.isLoose], [parent, isLoose]);
  });

/** What one side has removed was not changed on the other one, and nothing that is new there leads to it. */
function rejectLostEnds(before: Things, remover: Things, other: Things): void {
  const removed = [...before.keys()].filter((id) => !remover.has(id));
  if (removed.length === 0) return;
  const changed = [...other.values()].filter((thing) => !isSame(thing, before.get(thing.id)));
  const written = JSON.stringify(changed);
  if (removed.some((id) => written.includes(JSON.stringify(id)))) throw new Collision();
}
