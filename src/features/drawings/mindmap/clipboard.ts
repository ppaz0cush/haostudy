import {
  branchesIn,
  changeMap,
  findBranch,
  fromOutline,
  conceptOfLink,
  readMindmap,
  sayLooks,
  toOutline,
  writeMindmap,
  type Branch,
  type JsonValue,
  type Mindmap,
} from '@/domain';
import { SPACE } from '@/shared/config/space';

const TYPE = 'application/x-haostudy-mindmap';
/** Every line becomes a branch. A whole book would only slow down the map. */
export const MOST_PASTED = 500;

/** For another mindmap with everything about it, and for other programs as a list. */
export function copyBranchTo(data: DataTransfer, map: Mindmap, id: string): void {
  const branch = findBranch(changeMap(map, sayLooks).root, id);
  if (!branch) return;
  // The first of a mindmap never stands on its own.
  const { isLoose: _isLoose, ...root } = branch;
  data.setData(TYPE, JSON.stringify({ space: SPACE, map: writeMindmap({ root, lines: [] }) }));
  data.setData('text/plain', toOutline(branch));
}

/** Other websites can write into the clipboard as well, so only links into the app are taken over. */
export function readPasted(data: DataTransfer): Branch[] {
  const own = data.getData(TYPE);
  if (!own) return fromOutline(data.getData('text/plain'));
  try {
    const { space, map: copied } = JSON.parse(own) as { space: string; map: JsonValue };
    const map = changeMap(readMindmap(copied), ({ root }) => {
      for (const branch of branchesIn(root)) {
        if (typeof branch.text !== 'string') throw new Error('Not written by this app');
        // Tech and Life have no concept in common, so what is one there is only its name here.
        if (space === SPACE && typeof branch.link === 'string' && conceptOfLink(branch.link))
          continue;
        delete branch.link;
        delete branch.isNamed;
      }
    });
    return [map.root];
  } catch {
    return fromOutline(data.getData('text/plain'));
  }
}
