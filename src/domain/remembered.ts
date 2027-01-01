/*
 * What a private page of Render remembers, when it was changed in two places. The page itself brings both together (`src/page-script`), and the server does when a page is being closed and
 * cannot hear any more what somebody else has saved.
 */

/** Where a private page sends it, at the public address. No page can have this link. */
export const MEMORY_PATH = '/.memory';

/** When something happened. Many pages note that with each click or each time that they are opened, also those that keep nothing else. */
const TIMES = /\d{10,}|\d{4}-\d\d-\d\d[T\d:.Z+-]*/g;
/** Whether both say the same, apart from such a time. */
export const isAlmostSame = (a: string | undefined, b: string | undefined): boolean =>
  a?.replace(TIMES, '') === b?.replace(TIMES, '');

/**
 * Most pages keep everything in one place, such as `{"step-1":true,"step-2":false}`, so taking one of both texts would lose what was ticked on the other one. `base` is what both started from.
 * Undefined stands for what is not there. Where both have changed the same, what was done here counts, because that was last; but no sentence that he has written is ever left out.
 */
export function mergeTexts(
  base: string | undefined,
  mine: string | undefined,
  theirs: string | undefined,
): string | undefined {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  if (mine === undefined || theirs === undefined) return mine;
  try {
    const [before, here, there] = [base ?? 'null', mine, theirs].map(
      (text) => JSON.parse(text) as unknown,
    );
    return JSON.stringify(merge(before, here, there));
  } catch {
    const texts = [base ?? '', mine, theirs];
    if (texts.every(isNumbers)) {
      const [before, here, there] = texts.map((text) => text.split(',').filter(Boolean));
      return mergeLists(before!, here!, there!).join(',');
    }
    // Something that only the page can read.
    if ([mine, theirs].some((text) => /^\s*[[{]/.test(text))) return mine;
    return joinWords(base ?? '', mine, theirs);
  }
}

/** The numbers of the steps that are done, such as "0,2", and not "1,200". */
const isNumbers = (text: string): boolean =>
  /^(\d+(,\d+)*)?$/.test(text) && !/^\d{1,3}(,\d{3})+$/.test(text);

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** What a page writes for a step that nobody has touched. */
const isNothing = (value: unknown): boolean => [undefined, null, false, 0, ''].includes(value as null); // prettier-ignore

function merge(base: unknown, mine: unknown, theirs: unknown, isNote = false): unknown {
  if (isSame(mine, theirs) || isSame(theirs, base)) return mine;
  if (isSame(mine, base)) return theirs;
  // Both have begun with a page that had kept nothing yet, and most pages write everything with the first click.
  if (isNothing(base) && isNothing(mine)) return theirs ?? mine;
  if (isNothing(base) && isNothing(theirs)) return mine;
  if (isFields(mine) && isFields(theirs)) {
    const before = isFields(base) ? base : {};
    return Object.fromEntries(
      [...new Set([...Object.keys(theirs), ...Object.keys(mine)])].flatMap((name) => {
        const merged = merge(before[name], mine[name], theirs[name], mine.isNote === true);
        return merged === undefined ? [] : [[name, merged]];
      }),
    );
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    return mergeLists(Array.isArray(base) ? base : [], mine, theirs);
  }
  if (typeof mine === 'string' && typeof theirs === 'string') {
    return joinWords(typeof base === 'string' ? base : '', mine, theirs, isNote);
  }
  return mine;
}

function mergeLists(
  base: readonly unknown[],
  mine: readonly unknown[],
  theirs: readonly unknown[],
): readonly unknown[] {
  // Such as [true, false, false], one for each step.
  const isForSteps = [...base, ...mine, ...theirs].some((item) => typeof item === 'boolean' || item === null); // prettier-ignore
  const isNew = isForSteps && base.length === 0;
  if (mine.length === theirs.length && (isNew || base.length === mine.length)) {
    return mine.map((item, index) => merge(base[index], item, theirs[index]));
  }
  // Nobody can say which of them is which.
  if (isForSteps) return mine;
  // The names of all steps that are done, or tasks.
  const [before, here, there] = [base, mine, theirs].map(byName);
  const stays = [...there!].filter(([name]) => here!.has(name) || !before!.has(name));
  const added = [...here!].filter(([name]) => !there!.has(name) && !before!.has(name));
  return [
    ...stays.map(([name, item]) =>
      here!.has(name) ? merge(before!.get(name), here!.get(name), item) : item,
    ),
    ...added.map(([, item]) => item),
  ];
}

const NAMES = ['id', 'key', 'text', 'title', 'name', 'label', 'task'];
/** By what an item is called, or else by everything that it says. */
function byName(list: readonly unknown[]): Map<string, unknown> {
  const named = new Map<string, unknown>();
  for (const item of list) {
    const name = isFields(item) ? NAMES.find((one) => typeof item[one] !== 'object' && item[one] !== undefined) : undefined; // prettier-ignore
    const own = JSON.stringify(name ? [name, (item as Fields)[name]] : item);
    let count = 0;
    while (named.has(`${own} ${count}`)) count++;
    named.set(`${own} ${count}`, item);
  }
  return named;
}

/** With less than that, it is a word of the page and no note: a level, a day, or the name of a column. */
const isSentence = (text: string): boolean =>
  text.includes('\n') ||
  (text.match(/\p{L}{2,}/gu) ?? []).length > 3 ||
  (text.match(/\p{L}/gu) ?? []).length > 20;

/** Notes that were written in both places: what was added there comes below. `isNote`: it is sure that these are some. */
function joinWords(base: string, mine: string, theirs: string, isNote = false): string {
  if (!isNote && !isSentence(mine) && !isSentence(theirs)) return mine;
  const known = new Set(`${base}\n${mine}`.split('\n').map((line) => line.trim()));
  const added = theirs.split('\n').filter((line) => line.trim() && !known.has(line.trim()));
  return [...(mine.trim() === '' ? [] : [mine]), ...added].join('\n');
}
