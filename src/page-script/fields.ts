import {
  CONTROLS,
  fillIn,
  findControls,
  isEmpty,
  isSame,
  isSimilar,
  isTicked,
  isTickedByScript,
  isUsed,
  nameIn,
  noteChange,
  noteUse,
  valueOf,
  type Control,
  type Found,
  type Name,
  type Value,
} from './controls';
import type { Memory } from './memory';
import type { LocalStorage } from './storage';

/** What is remembered of a field. */
interface Filled {
  value: Value;
  /** The version of the HTML in which he has filled it in. */
  html: string;
  /** Where the page keeps this itself, in its `localStorage`. Then the page decides, and this is only for a later version of it. */
  keptIn?: string | undefined;
}
interface Remembered {
  key: string;
  name: Name;
  filled: Filled;
}

const FIELD = 'f:';

/** How long a page may take to fill in itself what it has kept. */
const OWN_START = 100;
/** How long it may take after it was loaded until it shows what it shows. */
const START = 1_000;
/** What the page writes within this time after something that he has done can be because of that. */
const AFTER = 5_000;
/** And within this time, it is about the very field that he has used. */
const AT_ONCE = 400;
/** A page can refuse what is filled in, and draw everything anew each time. */
const MOST_TRIES = 5;
/** What a page writes so often without him, such as a clock, is about nothing that he has done. */
const OFTEN = 3;

/** An id that the page makes up each time that it is opened. */
const isMadeUp = (id: string): boolean => /\d{6,}|[0-9a-f]{8,}|[«:_]r/i.test(id);

/** A button that takes everything away, and not only what belongs to one week. */
const isForAll = (words: string): boolean =>
  /\b(reset|restart|start over|clear|uncheck|untick)\b|đặt lại|làm lại|xo[áa] (hết|tất cả)/i.test(
    words,
  ) && !/\b(week|day|month|phase|section|stage|topic|this)\b|tuần|ngày|tháng|phần|này/i.test(words);

/** In which ways a field of another version can be the same one. Empty when it has none of that. */
const WAYS: readonly ((name: Name) => string)[] = [
  ({ kind, label, section }) => label && [kind, label, section].join('\n'),
  ({ kind, label }) => label && `${kind}\n${label}`,
  ({ kind, id }) => id && `${kind}\n${id}`,
];

/**
 * For pages that keep nothing themselves: what he ticks, chooses and writes is remembered, and filled in the next time.
 *
 * A tick in the wrong place is worse than one that is missing, so each rule here is about being sure:
 *
 * - **Who decides.** When the page keeps a field itself, it alone decides, and nothing is filled in. Otherwise the page follows the memory while it starts, and the memory follows the page
 *   from the moment when he touches something, so that its own "Reset" works.
 * - **Which field it is.** In the same HTML, only its exact name counts. In another version, only words that are there once, before and now.
 */
export function createFields(
  memory: Memory,
  { html, isLooping, onFill }: { html: string; isLooping: boolean; onFill: () => void },
) {
  let local: LocalStorage;
  /** What is on the page and was looked at already, with what it says. */
  const shown = new Map<string, Value>();
  const tries = new Map<string, number>();
  /** These could not be filled in yet, because the choice is missing. */
  const waiting = new Set<string>();
  let hasStarted = false;
  let hasTouched = false;
  /** From his click until what has changed by that is noted. */
  let isActing = false;
  let isFilling = false;
  let actedAt = 0;
  /** The words on the button that he has just pressed. */
  let pressed = '';
  /** What the page has written since, and how often each of it without him. */
  let writes: { name: string; text: string; isAtOnce: boolean }[] = [];
  const quiet = new Map<string, number>();
  /** What he has filled in, as long as nobody knows whether the page keeps it itself. */
  const unkept = new Set<string>();
  /** Whether the page decides by now. Some pages draw everything anew a moment after they were loaded, and he can be faster than that. */
  const isFollowing = (): boolean => hasTouched && hasStarted;

  const read = (key: string): Filled | null => {
    const text = memory.get(FIELD + key);
    return text === undefined ? null : (JSON.parse(text) as Filled);
  };
  const write = (key: string, { value, keptIn }: Omit<Filled, 'html'>): void =>
    memory.set(
      FIELD + key,
      JSON.stringify({ value, html, ...(keptIn !== undefined && { keptIn }) }),
    );
  const all = (): Remembered[] =>
    memory.names(FIELD).map((name) => {
      const key = name.slice(FIELD.length);
      return { key, name: nameIn(key), filled: read(key)! };
    });

  /** Finds what is remembered for a field. */
  function createSearch(
    present: ReadonlyMap<string, Found>,
  ): (key: string, one: Found) => Remembered | null {
    const remembered = all();
    const isNew = ({ filled }: Remembered) => filled.html !== html;
    const exact = new Map(remembered.map((one) => [one.key, one]));
    const taken = new Set<string>();
    const ways = WAYS.map((wayOf) => ({
      wayOf,
      before: Map.groupBy(remembered, ({ name }) => wayOf(name)),
      now: Map.groupBy(present.values(), wayOf),
    }));
    const isOnce = (one: Found, index: number): Remembered | null => {
      const { wayOf, before, now } = ways[index]!;
      const way = wayOf(one);
      const [match, ...others] = (way && before.get(way)) || [];
      return match && others.length === 0 && now.get(way)!.length === 1 && !taken.has(match.key)
        ? match
        : null;
    };
    const find = (key: string, one: Found): Remembered | null => {
      const own = exact.get(key);
      if (own && !isNew(own)) return own;
      const same = isOnce(one, 0);
      if (same && (isNew(same) || (isMadeUp(same.name.id) && isMadeUp(one.id)))) return same;
      const byLabel = isOnce(one, 1);
      if (byLabel && isNew(byLabel)) return byLabel;
      // With other words, it can be another step that has got this number. And a check box without words can be any.
      const byId = isOnce(one, 2);
      const isSure = byId && isNew(byId) && isSimilar(byId.name.label, one.label);
      return isSure && (one.label || one.kind !== 'checkbox') ? byId : null;
    };
    return (key, one) => {
      const found = find(key, one);
      if (found) taken.add(found.key);
      return found;
    };
  }

  /** Whether what the page has written can keep this field. Most pages write all steps that are done, by their id, their words or their place. */
  function canKeep(
    text: string,
    { id, label }: Name,
    value: Value,
    isAtOnce: boolean,
    boxes: number,
  ): boolean {
    if (typeof value !== 'boolean') {
      return [value].flat().every((words) => words !== '' && (text.includes(words) || text.includes(JSON.stringify(words).slice(1, -1)))); // prettier-ignore
    }
    const names = [id, label].filter((words) => words.length > 1);
    if (names.some((words) => text.toLowerCase().includes(words.toLowerCase()))) return true;
    if (isAtOnce) return /^[01]$|\b(true|false)\b|\[/.test(text);
    return (text.match(/\b(true|false)\b/g) ?? []).length === boxes;
  }
  /** Finds out which fields the page keeps itself. */
  function attribute(present: ReadonlyMap<string, Found>): void {
    const boxes = [...present.values()].filter(({ kind }) => kind === 'checkbox').length;
    for (const { name, text, isAtOnce } of writes) {
      if ((quiet.get(name) ?? 0) >= OFTEN) continue;
      for (const key of unkept) {
        const filled = read(key);
        const isOfThis = isAtOnce && (isFilling || isUsed(present.get(key)?.control));
        if (!filled || !canKeep(text, nameIn(key), filled.value, isOfThis, boxes)) continue;
        write(key, { value: filled.value, keptIn: name });
        unkept.delete(key);
      }
    }
  }

  /** Fills in what has appeared, and forgets what is gone: when it comes back, such as on another tab of the page, it is new. */
  function settle(): void {
    const present = findControls();
    for (const key of shown.keys()) if (!present.has(key)) shown.delete(key);
    const isStarting = !isFollowing() && !isActing;
    const isLooking = [...present.keys()].some((key) => isStarting || waiting.has(key) || !shown.has(key)); // prettier-ignore
    if (!isLooking) return;
    const search = createSearch(present);
    const before = new Map([...present].map(([key, { control }]) => [key, valueOf(control)]));
    const toFill = new Map<string, Value>();
    const disputed = new Map<string, Value>();
    /** What has another name by now, or is from another version. */
    const moved: { from: string; key: string; filled: Omit<Filled, 'html'> }[] = [];
    for (const [key, one] of present) {
      if (shown.has(key) && !isStarting && !waiting.has(key)) continue;
      const now = before.get(key)!;
      shown.set(key, now);
      const found = search(key, one);
      if (!found) continue;
      const { value, html: version, keptIn } = found.filled;
      const isNew = version !== html;
      const isKept = keptIn !== undefined && (!isNew || local.hasRead(keptIn));
      if (isNew || found.key !== key) {
        // Where the page has kept it before, this version does not look.
        const filled = { value, keptIn: isNew && !isKept ? undefined : keptIn };
        moved.push({ from: found.key, key, filled });
      }
      if (isSame(value, now)) continue;
      if (!isKept) toFill.set(key, value);
      else if (isNew) disputed.set(key, value);
    }
    for (const { from } of moved) memory.set(FIELD + from, undefined);
    for (const { key, filled } of moved) write(key, filled);
    for (const [key, value] of inOtherPlaces(present, disputed)) toFill.set(key, value);
    if (toFill.size > 0 && !isLooping) fill(present, before, toFill);
  }

  /**
   * In a new version, a page that keeps its steps by their number ticks others than before. Then the words count, and not the number. A page that shows nothing that is ticked has not mixed
   * them up: it has begun anew, such as on another day.
   */
  function inOtherPlaces(
    present: ReadonlyMap<string, Found>,
    disputed: ReadonlyMap<string, Value>,
  ): ReadonlyMap<string, Value> {
    const isMixedUp = [...present.values()].some(({ control }) => isTicked(control));
    if (disputed.size === 0 || !isMixedUp) return new Map();
    const strangers = [...present].filter(
      ([key, { kind, control }]) =>
        kind === 'checkbox' && read(key) === null && isTickedByScript(control),
    );
    return new Map([...disputed, ...strangers.map(([key]) => [key, false] as const)]);
  }

  function fill(
    present: ReadonlyMap<string, Found>,
    before: ReadonlyMap<string, Value>,
    toFill: ReadonlyMap<string, Value>,
  ): void {
    onFill();
    isFilling = true;
    const earlier = writes;
    writes = [];
    for (const [key, value] of toFill) {
      const count = (tries.get(key) ?? 0) + 1;
      tries.set(key, count);
      if (count > MOST_TRIES) continue;
      // The page may have drawn everything anew with the one before.
      const given = present.get(key)!.control;
      const control = given.isConnected ? given : findAgain(key);
      if (!control) continue;
      if (fillIn(control, value)) waiting.delete(key);
      else waiting.add(key);
      unkept.add(key);
    }
    // One box can tick others, such as "the whole week". He has not.
    for (const [key, { kind, control }] of findNow()) {
      const value = toFill.get(key) ?? before.get(key);
      if (kind !== 'checkbox' || value === undefined || isSame(value, valueOf(control))) continue;
      if ((tries.get(key) ?? 0) < MOST_TRIES) fillIn(control, value);
    }
    const after = findNow();
    for (const [key, { control }] of after) if (shown.has(key)) shown.set(key, valueOf(control));
    attribute(after);
    for (const key of toFill.keys()) unkept.delete(key);
    writes = earlier;
    isFilling = false;
  }
  function findNow(): Map<string, Found> {
    noteMutations();
    return findControls();
  }
  const findAgain = (key: string): Control | undefined => findNow().get(key)?.control;

  /** Remembers what is different since the last time. */
  function look(): void {
    const present = findNow();
    const changed: Found[] = [];
    for (const [key, one] of present) {
      const before = shown.get(key);
      // Something new is filled in first.
      if (before === undefined) continue;
      const value = valueOf(one.control);
      const filled = read(key);
      if (isSame(before, value)) {
        // The page has decided otherwise, such as when it was reset.
        const isOutdated = filled?.keptIn !== undefined && !isSame(filled.value, value);
        if (isOutdated && isFollowing() && !isLooping) write(key, { value, keptIn: filled.keptIn });
        continue;
      }
      changed.push(one);
      shown.set(key, value);
      waiting.delete(key);
      write(key, { value, keptIn: filled?.keptIn });
      if (filled?.keptIn === undefined) unkept.add(key);
    }
    if (
      pressed &&
      changed.length > 0 &&
      isForAll(pressed) &&
      changed.every(({ control }) => isEmpty(control))
    ) {
      // Also what is on other tabs of the page.
      for (const { key } of all()) if (!present.has(key)) memory.set(FIELD + key, undefined);
      pressed = '';
    }
    attribute(present);
    isActing = false;
    settle();
  }

  const observer = new MutationObserver((changes) => hear(changes));
  function hear(changes: readonly MutationRecord[]): void {
    if (changes.length === 0) return;
    noteChange();
    const isField = ({ addedNodes }: MutationRecord) =>
      Array.from(addedNodes).some(
        (node) =>
          node instanceof Element &&
          (node.matches(`${CONTROLS},option`) || node.querySelector(CONTROLS)),
      );
    if (!isFilling && changes.some(isField)) appear();
  }
  /** What the page has just done, before the browser says so. */
  const noteMutations = (): void => hear(observer.takeRecords());

  let timer = 0;
  /** With time for the page to fill in first what it keeps. */
  function appear(): void {
    clearTimeout(timer);
    if (memory.names('l:').length === 0) settle();
    else timer = window.setTimeout(settle, OWN_START);
  }

  return {
    /** What the page writes into its `localStorage`. */
    noteWrite(name: string, text: string | undefined): void {
      const time = Date.now() - actedAt;
      if (isFilling || time < AFTER)
        writes.push({ name, text: text ?? '', isAtOnce: isFilling || time < AT_ONCE });
      else if (hasStarted) quiet.set(name, (quiet.get(name) ?? 0) + 1);
    },
    /** Whether this is something that the page writes again and again without him. */
    isQuiet: (name: string): boolean => (quiet.get(name) ?? 0) >= OFTEN,
    /** He is about to use this. */
    noteAction(target: EventTarget | null): void {
      // What the page has written because of the one before.
      if (writes.length > 0 && unkept.size > 0) attribute(findNow());
      writes = [];
      [hasTouched, isActing, actedAt] = [true, true, Date.now()];
      const field = noteUse(target);
      const button =
        target instanceof Element ? target.closest('button,a,[role=button],input') : null;
      pressed = field
        ? ''
        : ((button as HTMLInputElement | null)?.value ?? '') + (button?.textContent ?? '');
    },
    look,
    start(given: LocalStorage): void {
      local = given;
      appear();
      observer.observe(document, { childList: true, characterData: true, subtree: true });
      // Some pages only begin when their pictures are there.
      const whenLoaded = (): void => {
        setTimeout(appear);
        setTimeout(() => (hasStarted = true), START);
      };
      if (document.readyState === 'complete') whenLoaded();
      else window.addEventListener('load', whenLoaded);
    },
    /** Something was changed on another computer. What the page keeps itself is not among it: the page has to begin anew for that. */
    follow(names: readonly string[]): void {
      const present = findNow();
      const before = new Map([...present].map(([key, { control }]) => [key, valueOf(control)]));
      const toFill = new Map<string, Value>();
      for (const name of names) {
        const key = name.slice(FIELD.length);
        const filled = name.startsWith(FIELD) && present.has(key) ? read(key) : null;
        if (filled && filled.keptIn === undefined) toFill.set(key, filled.value);
      }
      tries.clear();
      if (toFill.size > 0) fill(present, before, toFill);
    },
  };
}
