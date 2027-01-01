import { asLabel, isMore, withoutNumber, type Name, type Value } from './controls';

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
  /** What it is in, from the outside, with the words beside that: the days of a habit are in the habit. */
  above: readonly string[];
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
const isSame = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/** A list such as "0,2", and not a number such as "1,200". */
const isListed = (text: string): boolean =>
  /[,;|]/.test(text) && text.length < 2_000 && !/^\d{1,3}(,\d{3})+$/.test(text);
/** Pages keep JSON, lists such as "0,2", or a single word. In such a list, a single one looks like a number. */
function parseBoth(texts: readonly (string | undefined)[]): unknown[] {
  const parsed = texts.map((text) => {
    try {
      return { value: text === undefined ? undefined : (JSON.parse(text) as unknown) };
    } catch {
      return null;
    }
  });
  const isSeparated = texts.some((text, index) => !parsed[index] && isListed(text!));
  return texts.map((text, index) =>
    isSeparated
      ? (text ?? '')
          .split(/[,;|]/)
          .map((part) => part.trim())
          .filter(Boolean)
      : parsed[index]
        ? parsed[index].value
        : text,
  );
}

/** With more in it, it is no thing with a title, but a list of things. */
const MOST_BESIDE = 20;

function differencesIn({ place, before, after }: Written): Difference[] {
  const found: Difference[] = [];
  const walk = (
    name: string,
    from: unknown,
    to: unknown,
    near: readonly string[],
    above: readonly string[],
  ): void => {
    if (isSame(from, to)) return;
    if ((isObject(from) || isNothing(from)) && (isObject(to) || isNothing(to)) && (from ?? to)) {
      const [a, b] = [(from ?? {}) as Record<string, unknown>, (to ?? {}) as Record<string, unknown>]; // prettier-ignore
      const whole = { ...a, ...b };
      const names = Object.keys(whole);
      const said = names.length > MOST_BESIDE ? [] : names.filter((one) => typeof whole[one] === 'string'); // prettier-ignore
      for (const key of names) {
        if (isSame(a[key], b[key])) continue;
        const beside = said.filter((one) => one !== key).map((one) => whole[one] as string);
        walk(key, a[key], b[key], beside, [...above, name, ...beside]);
      }
      return;
    }
    if ((isList(from) || isNothing(from)) && (isList(to) || isNothing(to)) && (from ?? to)) {
      const [a, b] = [(from ?? []) as readonly unknown[], (to ?? []) as readonly unknown[]];
      const isOfThings = [...a, ...b].some((item) => isObject(item) || typeof item === 'boolean');
      if (isOfThings && (a.length === b.length || a.length * b.length === 0)) {
        for (let index = 0; index < Math.max(a.length, b.length); index++)
          walk(String(index), a[index], b[index], [], [...above, name]);
        return;
      }
      const add = (
        list: readonly unknown[],
        other: readonly unknown[],
        side: 'from' | 'to',
      ): void => {
        // prettier-ignore
        const known = new Set(other.map((item) => JSON.stringify(item)));
        for (const item of list) {
          if (known.has(JSON.stringify(item))) continue;
          const both = { from: undefined, to: undefined, [side]: item };
          found.push({ name, ...both, isItem: true, near: [], above: [...above, name] });
        }
      };
      add(a, b, 'from');
      add(b, a, 'to');
      return;
    }
    found.push({ name, from, to, isItem: false, near, above });
  };
  const [from, to] = parseBoth([before, after]);
  walk(place, from, to, [], []);
  return found;
}

const plain = (text: string): string =>
  text
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
const isDay = (text: string): boolean =>
  /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|^\w{3} \w{3} \d\d \d{4}/.test(text);
const isNumber = (value: unknown): boolean => /^\d+([.,]\d+)?\s*%?$/.test(String(value));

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
  /** What all radio buttons of one question have in common. */
  group: string;
}

/** What can be found out from one thing that a page has written. Each field asks for that, and there can be thousands, so everything is worked out once. */
export interface Evidence {
  /**
   * Whether the page has written down this field. Then it keeps it itself. Most pages write all steps that are done by their id, their words or their place, as a list, or as true and false.
   * Only a count of them, the last one, or the day on which he has learned something does not bring a tick back. `isAtOnce`: it was written right after he has used this very field.
   */
  keeps: (field: Field, isAtOnce: boolean, boxes: number) => boolean;
  /** Whether a number has become larger, such as points. When that comes from filling in, they are counted twice. */
  hasCounted: boolean;
}

export function examine(written: Written): Evidence {
  const differences = differencesIn(written);
  const days = differences.filter((one) => isDay(one.isItem ? itemOf(one) : one.name));
  const named = differences.flatMap((one) => [one.name, ...one.near, ...(one.isItem ? [itemOf(one)] : [])]); // prettier-ignore
  const [ids, words] = [new Set(named.map(plain)), new Set(named.map((one) => asLabel(one)))];
  const said = new Set(differences.flatMap(({ to }) => (isNothing(to) ? [] : [String(to)])));
  const answers = written.after?.match(/\b(true|false)\b/g)?.length ?? 0;
  const isStep = differences.some((one) => isOneStep(one, written.place));
  return {
    keeps(field, isAtOnce, boxes) {
      const { kind, id, label, value, choices } = field;
      if (typeof value !== 'boolean') {
        const own = [value].flat().filter((text) => text !== '');
        return own.length > 0 && own.every((text) => [text, ...choices].some((one) => said.has(one))); // prettier-ignore
      }
      // All boxes of a group can have one name, and then their value says which one it is.
      const own = [id, ...id.split('=').slice(1)].map(plain).filter((one) => one !== '' && one !== 'on'); // prettier-ignore
      if (own.some((one) => ids.has(one)) && kind !== 'radio') return true;
      if (label && (words.has(label) || words.has(withoutNumber(label)))) return true;
      if (kind === 'radio') return differences.some((one) => isAnswer(one, field));
      if (days.some((one) => isDayOf(one, field))) return true;
      return isAtOnce ? isStep : boxes > 0 && answers === boxes;
    },
    hasCounted: differences.some(
      ({ from, to }) =>
        isNumber(from) &&
        isNumber(to) &&
        Number.parseFloat(String(to)) > Number.parseFloat(String(from)) &&
        // And not the time.
        Number.parseFloat(String(to)) < 1e9,
    ),
  };
}

const itemOf = ({ from, to }: Difference): string => String(to ?? from);

/** Right after he has ticked one: this can only be that one. */
function isOneStep(one: Difference, place: string): boolean {
  const { name, from, to, isItem } = one;
  if (isItem) return !isDay(itemOf(one));
  // The first one of all, in a list such as "0,2".
  if (name === place && isNothing(from) && String(to) === '0') return true;
  if (!isSwitched(one) || isDay(name) || OTHER.test(name)) return false;
  // A number can also say how many there are.
  return [from, to].some((value) => typeof value === 'boolean' || value === 'true' || value === 'false') || /\d$/.test(name); // prettier-ignore
}

/** In a calendar, a box is only called "5", "jan 5" or "mon 5". */
const DATE =
  /^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)\p{L}* )*(\d{1,2})\b/u;
/** A page for habits writes down the days, for each habit or in each box. The days on which he has learned something at all are no step. */
function isDayOf(one: Difference, { id, label }: Field): boolean {
  const day = one.isItem ? itemOf(one) : one.name;
  const [place = '', ...above] = one.above;
  const isIts = (name: string) => name !== '' && plain(name) === plain(id);
  if (isIts(place) || asLabel(place) === label) return true;
  // One of several things has this day.
  if (above.some((name) => isIts(name) || /\d$/.test(name) || isMore(asLabel(name), label))) return true; // prettier-ignore
  const [, number] = DATE.exec(label) ?? [];
  const isInDay = number !== undefined && day.match(/\d+/g)?.map(Number).includes(Number(number));
  return isInDay === true || plain(id).includes(plain(day));
}

/** "2" can be an answer, and also how many of them were right. */
function isAnswer(
  { name, to, isItem, above }: Difference,
  { group, label, choices }: Field,
): boolean {
  const answer = String(to);
  if (isNothing(to) || !(choices.includes(answer) || (label && asLabel(answer) === label))) return false; // prettier-ignore
  const isAsked = [name, ...above].some((one) => plain(one) === plain(group));
  return isAsked || isItem || /\d$/.test(name) || !isNumber(answer);
}
