import { createBranch, type Branch } from './tree';

const BULLET = /^(?:[-*+•◦▪‣–]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?/;
const TAB = 4;

/** A branch as a list, which every other program understands. */
export const toOutline = (branch: Branch, depth = 0): string =>
  [
    `${'  '.repeat(depth)}- ${branch.text.replace(/\s*\n\s*/g, ' ')}`,
    ...branch.children.map((child) => toOutline(child, depth + 1)),
  ].join('\n');

/** Every line of a text becomes a branch. One that is further to the right belongs below the one before. */
export function fromOutline(text: string): Branch[] {
  const found: Branch[] = [];
  /** The branches below which the next line can belong, with how far to the right each of them is. */
  let above: { indent: number; branch: Branch }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const words = line.trim().replace(BULLET, '');
    if (!words) continue;
    const [space = ''] = /^\s*/.exec(line) ?? [];
    const indent = [...space].reduce((sum, letter) => sum + (letter === '\t' ? TAB : 1), 0);
    const branch = createBranch(words);
    above = above.filter((one) => one.indent < indent);
    (above.at(-1)?.branch.children ?? found).push(branch);
    above.push({ indent, branch });
  }
  return found;
}
