import type { Name, Value } from './controls';

/** One thing that is different in what a page keeps, such as `done` of the third task from false to true. */
interface Difference {
  /** What it is called, or its place in a list. For a text that says only one thing, the name under which the page keeps it. */
  name: string;
  from: unknown;
  to: unknown;
  /** One more or one less in a list, such as the names of all steps that are done. */
  isItem: boolean;
  /** The words beside it, such as the title of the task. */
  near: readonly string[];
}

/** What a page has written within a moment, and what was there before. */
export interface Written {
  place: string;
  before: string | undefined;
  after: string | undefined;
  /** Whether it was right after he has used a field. */
  isAtOnce: boolean;
}

const isList = Array.isArray as (value: unknown) => value is readonly unknown[];
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !isList(value);
const isNothing = (value: unknown): boolean => value === undefined || value === null;
const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Pages keep JSON, lists such as "0,2", or a single word. */
function parse(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return /[,;|]/.test(text) && text.length < 2_000 ? text.split(/[,;|]/).map((part) => part.trim()) : text; // prettier-ignore
  }
}

function differencesIn({ place, before, after }: Written): Difference[] {
  const found: Difference[] = [];
  const walk = (name: string, from: unknown, to: unknown, near: readonly string[]): void => {
    if (isSame(from, to)) return;
    if ((isObject(from) || isNothing(from)) && (isObject(to) || isNothing(to)) && (from ?? to)) {
      const [a, b] = [(from ?? {}) as Record<string, unknown>, (to ?? {}) as Record<string, unknown>]; // prettier-ignore
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const beside = Object.entries({ ...a, ...b }).flatMap(([other, value]) =>
          other !== key && typeof value === 'string' ? [value] : [],
        );
        walk(key, a[key], b[key], beside);
      }
      return;
    }
    if ((isList(from) || isNothing(from)) && (isList(to) || isNothing(to)) && (from ?? to)) {
      const [a, b] = [(from ?? []) as readonly unknown[], (to ?? []) as readonly unknown[]];
      const isOfThings = [...a, ...b].some((item) => isObject(item) || typeof item === 'boolean');
      if (isOfThings && (a.length === b.length || a.length * b.length === 0)) {
        for (let index = 0; index < Math.max(a.length, b.length); index++)
          walk(String(index), a[index], b[index], []);
        return;
      }
      const has = (list: readonly unknown[], item: unknown) =>
        list.some((one) => isSame(one, item));
      for (const item of a) if (!has(b, item)) found.push({ name, from: item, to: undefined, isItem: true, near: [] }); // prettier-ignore
      for (const item of b) if (!has(a, item)) found.push({ name, from: undefined, to: item, isItem: true, near: [] }); // prettier-ignore
      return;
    }
    found.push({ name, from, to, isItem: false, near });
  };
  walk(place, parse(before), parse(after), []);
  return found;
}

const plain = (text: string): string =>
  text
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
const isDay = (text: string): boolean =>
  /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|^\w{3} \w{3} \d\d \d{4}/.test(text);
const isCounter = (value: unknown): boolean => /^\d+([.,]\d+)?\s*%?$/.test(String(value));

const ON: readonly unknown[] = [true, 1, '1', 'true', 'done'];
const OFF: readonly unknown[] = [undefined, null, false, 0, '', '0', 'false'];
const isSwitched = ({ from, to }: Difference): boolean =>
  (ON.includes(from) && OFF.includes(to)) || (OFF.includes(from) && ON.includes(to));
/** What a page also keeps as true or false, and is no step. */
const OTHER =
  /dark|theme|mode|running|playing|paused|open|expanded|collapsed|visible|sound|muted|streak/i;

/** What a field is called and says, as a page could write it down. */
interface Field extends Pick<Name, 'kind' | 'id' | 'label'> {
  value: Value;
  /** Of a choice, its words and what the page calls it. */
  choices: readonly string[];
}

/**
 * Whether the page has written down this field. Then it keeps it itself. Most pages write all steps that are done by their id, their words or their place, as a list, or as true and false.
 * Only a count of them, the last one, or the day on which he has learned something does not bring a tick back.
 */
export function isKeptIn(written: Written, field: Field, boxes: number): boolean {
  const differences = differencesIn(written);
  if (typeof field.value !== 'boolean') {
    const said = [field.value].flat().filter((words) => words !== '');
    const isSaid = (words: string) =>
      differences.some(
        ({ to }) => !isNothing(to) && [words, ...field.choices].includes(String(to)),
      );
    return said.length > 0 && said.every(isSaid);
  }
  const own = [field.id, field.label, ...field.id.split('=').slice(1)].map(plain).filter(Boolean);
  const isOwn = (words: string) => words !== '' && own.includes(plain(words));
  if (
    differences.some(
      ({ name, from, to, isItem, near }) =>
        isOwn(name) ||
        near.some(isOwn) ||
        (isItem && isOwn(String(to ?? from))) ||
        (field.kind === 'radio' && isOwn(String(to))),
    )
  ) {
    return true;
  }
  if (!written.isAtOnce) {
    const all = written.after?.match(/\b(true|false)\b/g) ?? [];
    return boxes > 0 && all.length === boxes;
  }
  return differences.some((one) => {
    const { name, from, to, isItem } = one;
    if (isItem) return !isDay(String(to ?? from));
    if (!isSwitched(one) || isDay(name) || OTHER.test(name)) return false;
    // A number can also say how many there are.
    return [from, to].some((value) => typeof value === 'boolean' || value === 'true' || value === 'false') || /\d$/.test(name); // prettier-ignore
  });
}

/** Whether the page has only counted something, such as points. Then it must not count that again when it is filled in. */
export const isCounted = (written: Written): boolean =>
  differencesIn(written).some(
    ({ from, to }) => isCounter(to) && (isNothing(from) || isCounter(from)),
  );
