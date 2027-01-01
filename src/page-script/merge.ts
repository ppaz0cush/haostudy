/**
 * Two computers can change what a page remembers at the same time. Most pages keep everything in one place, such as `{"step-1":true,"step-2":false}`, so taking one of both texts would lose
 * what was ticked on the other one. `base` is what both started from. Undefined stands for what is not there.
 */
export function mergeTexts(
  base: string | undefined,
  mine: string | undefined,
  theirs: string | undefined,
): string | undefined {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  // Here it was changed last.
  if (mine === undefined || theirs === undefined) return mine;
  try {
    const [before, here, there] = [base ?? 'null', mine, theirs].map(
      (text) => JSON.parse(text) as unknown,
    );
    return JSON.stringify(merge(before, here, there));
  } catch {
    return mine;
  }
}

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function merge(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (isSame(mine, theirs) || isSame(theirs, base)) return mine;
  if (isSame(mine, base)) return theirs;
  if (isFields(mine) && isFields(theirs)) {
    const before = isFields(base) ? base : {};
    return Object.fromEntries(
      [...new Set([...Object.keys(theirs), ...Object.keys(mine)])].flatMap((name) => {
        const merged = merge(before[name], mine[name], theirs[name]);
        return merged === undefined ? [] : [[name, merged]];
      }),
    );
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    return mergeLists(Array.isArray(base) ? base : [], mine, theirs);
  }
  return mine;
}

function mergeLists(
  base: readonly unknown[],
  mine: readonly unknown[],
  theirs: readonly unknown[],
): readonly unknown[] {
  // Such as [true, false, false], one for each step.
  if (base.length === mine.length && mine.length === theirs.length) {
    return mine.map((item, index) => merge(base[index], item, theirs[index]));
  }
  // Or the names of all steps that are done, or tasks with an id.
  const [before, here, there] = [base, mine, theirs].map(byName);
  if (!before || !here || !there) return mine;
  const stays = [...there].filter(([name]) => here.has(name) || !before.has(name));
  const added = [...here].filter(([name]) => !there.has(name) && !before.has(name));
  return [
    ...stays.map(([name, item]) =>
      here.has(name) ? merge(before.get(name), here.get(name), item) : item,
    ),
    ...added.map(([, item]) => item),
  ];
}

/** Null when the items cannot be told apart. */
function byName(list: readonly unknown[]): Map<string, unknown> | null {
  const named = new Map<string, unknown>();
  for (const item of list) {
    const name = isFields(item) ? item.id : item;
    if (typeof name !== 'string' && typeof name !== 'number') return null;
    named.set(JSON.stringify(name), item);
  }
  return named.size === list.length ? named : null;
}
