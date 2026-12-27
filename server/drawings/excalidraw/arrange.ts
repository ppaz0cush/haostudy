import { findFreeCenter, layeredLayout, type DrawingContent } from '@/domain';
import { connectedBy } from './arrows';
import { isBindable, isFrame, isLinear } from './elements';
import { around, middleOf, Scene, type Area, type Element } from './scene';

export type Direction = 'down' | 'right';
type Place = Pick<Area, 'x' | 'y'>;

/** Around everything in a frame. It cuts off what is outside, and words on an arrow can be wider than the shapes. */
const FRAME_PADDING = 36;
/** The name of a frame stands above it. */
const FRAME_NAME = 24;
const EMPTY_FRAME = { width: 200, height: 120 };
/** Between two shapes that are not connected. */
const GAP = 36;
/** The layout leaves this free for an arrow. It knows how long the words on it are, but not how high. */
const ARROW = 78;
/** How much of the arrow should be seen on both sides of its words. */
const AROUND_WORDS = 24;
/** The layout counts this much for each letter on a line. */
const LETTER = 6;

/** What has a place of its own. Words belong to their shape, and arrows follow what they connect. */
export const hasPlace = (element: Element): boolean =>
  !isLinear(element) && !(element.type === 'text' && element.containerId);

/** An arrow that the user has led around something. Only its ends follow, and the way between them is his. */
const hasBends = ({ points = [], elbowed }: Element): boolean => points.length > 2 && !elbowed;
/** Words and arrows get their places at the end, from the shapes that they belong to. */
const isFollowing = (element: Element): boolean =>
  isLinear(element) ? connectedBy(element).length === 2 && !hasBends(element) : !hasPlace(element);

/** A frame takes along what is in it, as when the user moves it. */
export function move(scene: Scene, element: Element, { x, y }: Place): void {
  const [right, down] = [x - element.x, y - element.y];
  scene.change(element.id, { x, y });
  if (!isFrame(element)) return;
  for (const member of scene.list().filter(({ frameId }) => frameId === element.id)) {
    if (isFollowing(member)) continue;
    scene.change(member.id, { x: member.x + right, y: member.y + down });
  }
}

/** Makes a frame so large that everything is in it, but never smaller than it is. */
export function growFrame(scene: Scene, id: string, own?: Area): void {
  const members = scene.list().filter((it) => it.frameId === id && hasPlace(it));
  if (members.length === 0) return;
  const { x, y, width, height } = around(members);
  const needed = {
    x: x - FRAME_PADDING,
    y: y - FRAME_PADDING,
    width: width + 2 * FRAME_PADDING,
    height: height + 2 * FRAME_PADDING,
  };
  scene.change(id, own ? around([own, needed]) : needed);
}

/**
 * Finds places for these elements by how they are connected. Everything else stays where it is, and they are put beside
 * it: what the user has arranged never moves by itself.
 */
export function arrange(scene: Scene, ids: ReadonlySet<string>, direction: Direction): void {
  const chosen = scene.list().filter(({ id }) => ids.has(id));
  for (const { id } of chosen.filter(isFrame)) {
    layOut(
      scene,
      chosen.filter(({ frameId }) => frameId === id),
      direction,
    );
    scene.change(id, { x: 0, y: 0, ...EMPTY_FRAME });
    growFrame(scene, id);
  }
  const outside = chosen.filter(({ frameId }) => !frameId || !ids.has(frameId));
  // Frames first, because they grow, and then what is outside of them.
  const frames = new Set(outside.map(({ frameId }) => frameId).toSorted((one) => (one ? -1 : 1)));
  for (const frameId of frames) {
    const isHere = (element: Element) => element.frameId === frameId;
    const others = scene.list().filter((it) => isHere(it) && hasPlace(it) && !ids.has(it.id));
    const group = outside.filter(isHere);
    layOut(scene, group, direction);
    if (others.length > 0) putBeside(scene, group, others, direction);
    if (frameId) growFrame(scene, frameId, scene.get(frameId));
  }
}

/** For more than these a request would take too long. */
const MOST_ARRANGED = 100;

/** Places can be found where arrows tell how things belong together. What is drawn freely or grouped has a meaning of its own. */
export const canArrange = (scene: Scene): boolean =>
  scene.list().filter(hasPlace).length <= MOST_ARRANGED &&
  scene
    .list()
    .every(
      (element) => isFollowing(element) || (isBindable(element) && element.groupIds.length === 0),
    );

/** The direction in which a drawing is arranged, or none as soon as the user has moved something. */
export function directionOf(content: DrawingContent): Direction | undefined {
  const stored = new Scene(content);
  const placed = stored.list().filter(hasPlace);
  // An arranged drawing begins there, and hardly another one does.
  if (around(placed).x !== 0 || !canArrange(stored)) return undefined;
  const ids = new Set(placed.map(({ id }) => id));
  return (['down', 'right'] as const).find((direction) => {
    const scene = new Scene(content);
    arrange(scene, ids, direction);
    return !placed.some(({ id }) => scene.isMoved(id));
  });
}

/** The arrows between these elements. One to something in a frame counts for the frame. */
function linksBetween(scene: Scene, elements: readonly Element[]) {
  const own = new Set(elements.map(({ id }) => id));
  const ownerOf = (id: string) => (own.has(id) ? id : (scene.get(id)?.frameId ?? ''));
  return scene.list().flatMap((arrow) => {
    const [source, target] = connectedBy(arrow).map(ownerOf);
    return source && target && own.has(source) && own.has(target)
      ? [{ source, target, words: scene.wordsOf(arrow.id) }]
      : [];
  });
}

/** Beginning at 0, 0. From left to right it is a layout from top to bottom with its sides swapped. */
function layOut(scene: Scene, elements: readonly Element[], direction: Direction): void {
  const [along, across] =
    direction === 'down' ? (['height', 'width'] as const) : (['width', 'height'] as const);
  const links = linksBetween(scene, elements);
  const longest = Math.max(0, ...links.map(({ words }) => words?.[along] ?? 0));
  const room = longest && Math.max(0, longest + 2 * AROUND_WORDS - ARROW);
  const nodes = elements.map(({ id }) => {
    const element = scene.get(id)!;
    const name = isFrame(element) ? FRAME_NAME : 0;
    const size = { width: element.width, height: element.height + name };
    return { element, name, id, width: size[across], height: size[along] + room };
  });
  const places = layeredLayout(
    nodes,
    links.map(({ words, ...ends }) => ({
      ...ends,
      label: ' '.repeat(Math.ceil((words?.[across] ?? 0) / LETTER)),
    })),
  );
  for (const { element, name, id } of nodes) {
    const { x, y } = places.get(id)!;
    const place = direction === 'down' ? { x, y } : { x: y, y: x };
    move(scene, element, { ...place, y: place.y + name });
  }
}

/** Near what they are connected with, or after everything else. They cover nothing. */
function putBeside(
  scene: Scene,
  group: readonly Element[],
  others: readonly Element[],
  direction: Direction,
): void {
  const added = group.map(({ id }) => scene.get(id)!);
  const isAdded = new Set(group.map(({ id }) => id));
  const links = linksBetween(scene, [...added, ...others]).filter(
    ({ source, target }) => isAdded.has(source) !== isAdded.has(target),
  );
  const before = links.filter(({ target }) => isAdded.has(target)).map(({ source }) => source);
  const after = links.filter(({ source }) => isAdded.has(source)).map(({ target }) => target);
  const near = before.length > 0 ? before : after;
  const block = around(added);
  const beside = around(near.length > 0 ? near.map((id) => scene.get(id)!) : others);
  // In a frame, a row is continued.
  const isRow =
    near.length > 0
      ? direction === 'right'
      : Boolean(added[0]!.frameId) && beside.width > beside.height;
  const gap = near.length > 0 ? ARROW + AROUND_WORDS : GAP;
  const side = before.length === 0 && after.length > 0 ? -1 : 1;
  const [x, y] = middleOf(beside);
  const center = findFreeCenter(
    others,
    isRow
      ? { x: x + side * (gap + (beside.width + block.width) / 2), y }
      : { x, y: y + side * (gap + (beside.height + block.height) / 2) },
    block,
  );
  const now = middleOf(block);
  for (const element of added) {
    move(scene, element, {
      x: Math.round(element.x + center.x - now[0]),
      y: Math.round(element.y + center.y - now[1]),
    });
  }
}
