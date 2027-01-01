import {
  addChild,
  colorBranch,
  conceptOfLink,
  createBranch,
  createRelationship,
  findBranch,
  lookLike,
  moveBranch,
  readMindmap,
  removeBranch,
  writeMindmap,
  type JsonValue,
} from '@/domain';
import { ApiError } from '../../http/errors';
import type { WorkingCopy } from '../../shared/working-copy';
import {
  isArrow,
  isFrame,
  isNode,
  kindOf,
  requireEnds,
  targetOf,
  type Order,
  type Thing,
} from './things';

/** Draws on a mindmap with what the app itself uses. A line between two concepts is one that is everywhere. */
export function drawOnMindmap(scene: JsonValue, { things, remove }: Order, copy: WorkingCopy) {
  const map = readMindmap(scene);
  const { root } = map;
  if (things.some(isFrame)) throw new ApiError('bad_request', 'A mindmap has no frames');
  for (const id of remove) removeBranch(map, id);
  map.lines = map.lines.filter(({ id }) => !remove.includes(id));

  const requireAbove = ({ id, below = root.id }: Thing) => {
    if (findBranch(root, below)) return below;
    throw new ApiError(
      'bad_request',
      `There is no branch "${below}" above "${id}". Send the one above first`,
    );
  };
  for (const one of things.filter(isNode)) {
    let branch = findBranch(root, one.id);
    if (!branch) {
      branch = { ...createBranch(), id: one.id };
      const above = requireAbove(one);
      lookLike(map, branch, above);
      addChild(map, above, branch);
    } else if (one.below !== undefined) moveBranch(map, one.id, requireAbove(one));
    if (one.words !== undefined) {
      branch.text = one.words;
      delete branch.isNamed;
    }
    const target = targetOf(one, copy);
    if (target) {
      branch.link = target.link;
      if (!branch.text || branch.isNamed) {
        Object.assign(branch, { text: target.title, isNamed: true });
      }
    }
    if (one.note) branch.note = one.note;
    else if (one.note === '') delete branch.note;
    if (one.color) colorBranch(map, one.id, one.color);
  }

  for (const one of things.filter(isArrow)) {
    const { id, words: text = '', note } = one;
    const present = map.lines.find((line) => line.id === id);
    if (present) {
      Object.assign(present, one.words !== undefined && { text }, note !== undefined && { note });
      continue;
    }
    const { from, to } = requireEnds(one, (end) => findBranch(root, end) !== undefined);
    const [sourceId, targetId] = [from, to].map((end) =>
      conceptOfLink(findBranch(root, end)?.link ?? ''),
    );
    if (sourceId && targetId) {
      const typeId = kindOf(one, copy);
      const said = typeId ? { typeId } : { label: text, directed: true };
      createRelationship(copy, { sourceId, targetId, ...said, ...(note && { note }) });
    } else map.lines.push({ id, from, to, text, ...(note && { note }) });
  }
  return writeMindmap(map);
}
