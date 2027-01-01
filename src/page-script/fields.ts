import {
  choicesOf,
  CONTROLS,
  dateByPage,
  fillIn,
  findControls,
  isForNotes,
  isEmpty,
  isSame,
  isMore,
  isTicked,
  isTickedByScript,
  isUsed,
  nameIn,
  noteRepeated,
  noteChange,
  noteUse,
  valueOf,
  withoutNumber,
  wordsOfContext,
  type Control,
  type Found,
  type Name,
  type Others,
  type Value,
} from './controls';
import { examine, type Written } from './evidence';
import type { Memory } from './memory';
import type { LocalStorage } from './storage';

/** What is remembered of a field. */
interface Filled {
  value: Value;
  /** The version of the HTML in which he has filled it in. */
  html: string;
  /** Where the page keeps this itself, in its `localStorage`. Then the page decides, and this is only for a later version of it. */
  keptIn?: string | undefined;
  /** The page keeps points, but not for what. Then it must hear nothing of what is filled in, or it would count that again. */
  isCounted?: boolean | undefined;
  /** What the page had written into a field for a day, usually today. On another day, his choice is over. */
  instead?: string | undefined;
  /** Of sentences, none is left out when he has written on two computers (`src/domain/remembered.ts`). */
  isNote?: boolean | undefined;
  /** Whether its words alone say which one it is. */
  others?: Others;
}
interface Remembered {
  key: string;
  name: Name;
  filled: Filled;
}

const FIELD = 'f:';

/** How long a page may take to fill in itself what it has kept. */
const OWN_START = 100;
/** Between two looks at everything. */
const REST = 200;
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

/** What the page keeps itself is only noted for a later version. In one with more steps than that, there would be no room for what has to be saved. */
const MOST_KEPT = 500;

/** An id that the page makes up each time that it is opened. */
const isMadeUp = (id: string): boolean => /\d{6,}|[0-9a-f]{8,}|^[«:_]r_?\w+[»:_]$/i.test(id);

/** A button that takes everything away, and not only what belongs to one week, or only the notes. */
const isForAll = (words: string): boolean =>
  /^\W*(reset|restart|start over|đặt lại|làm lại)\W*$/i.test(words) ||
  (/\b(reset|clear|uncheck|untick|delete|remove)\b|đặt lại|làm lại|xo[áa]/i.test(words) &&
    /\b(all|everything|progress)\b|hết|tất cả|tiến độ/i.test(words) &&
    !/\b(week|day|month|phase|section|stage|topic|this|notes?|text|filters?|search)\b|tuần|ngày|tháng|phần|này|ghi chú/i.test(
      words,
    ));

/** In which ways a field can be the same one in another version. */
interface Way {
  /** Empty when it has none of that. */
  of: (name: Name) => string;
  /** Whether that is enough to be sure, when both have only this in common. */
  isEnough?: (before: Name & Pick<Filled, 'others'>, now: Name) => boolean;
}
/** On another card, it is another one. */
const isOnSameCard = (before: Name, now: Name): boolean =>
  before.context === '' || isMore(wordsOfContext(before.context), wordsOfContext(now.context));
const WAYS: readonly Way[] = [
  {
    of: ({ kind, label, section, context }) =>
      label && [kind, label, section, wordsOfContext(context)].join('\n'),
  },
  {
    of: ({ kind, label, context }) =>
      label && context && `${kind}\n${label}\n${wordsOfContext(context)}`,
  },
  {
    of: ({ kind, label, section }) => label && [kind, label, section].join('\n'),
    isEnough: isOnSameCard,
  },
  {
    of: ({ kind, label }) => label && `${kind}\n${label}`,
    isEnough: (before, now) => before.others !== 'same' && isOnSameCard(before, now),
  },
  // With one more in front, "2. Kafka" is "3. Kafka" by now.
  {
    of: ({ kind, label, context }) =>
      label && [kind, withoutNumber(label), withoutNumber(wordsOfContext(context))].join('\n'),
    isEnough: (before) => before.others === undefined,
  },
  // Only at the end: with another word, it can be another step that has got this number. And a check box without words can be any.
  {
    of: ({ kind, id }) => id && `${kind}\n${id}`,
    isEnough: (before, now) =>
      isMore(before.label, now.label) && (now.label !== '' || now.kind !== 'checkbox'),
  },
];

interface Options {
  html: string;
  /** Filling in has loaded the page again and again. */
  isLooping: boolean;
  onFill: () => void;
  /** The page has counted something twice. That was put right, but the page knows it only when it begins anew. */
  onCounted: () => void;
}

/**
 * For pages that keep nothing themselves: what he ticks, chooses and writes is remembered, and filled in the next time.
 *
 * A tick in the wrong place is worse than one that is missing, so each rule here is about being sure:
 *
 * - **Who decides.** When the page keeps a field itself, it alone decides, and nothing is filled in. Otherwise the page follows the memory while it starts, and the memory follows the page
 *   from the moment when he touches something, so that its own "Reset" works.
 * - **Which field it is.** In the same HTML, only its exact name counts. In another version, only words that are there once, before and now.
 */
export function createFields(memory: Memory, { html, isLooping, onFill, onCounted }: Options) {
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
  let hasUsedField = false;
  /** What the page has written since, and how often each of it without him. */
  let writes = new Map<string, Written>();
  const quiet = new Map<string, number>();
  /** What he has filled in, as long as nobody knows whether the page keeps it itself, with the places where something was written at the same moment. */
  const unkept = new Map<string, ReadonlySet<string>>();
  /** What the page itself has written into its fields for a day. */
  const dates = new Map<string, string>();
  let isCounting = false;
  /** What was filled in without telling the page. When it draws everything anew, it does not know that. */
  const untold = new Set<string>();
  const isQuiet = (place: string): boolean => (quiet.get(place) ?? 0) >= OFTEN;
  /** Whether the page decides by now. Some pages draw everything anew a moment after they were loaded, and he can be faster than that. */
  const isFollowing = (): boolean => hasTouched && hasStarted;

  const read = (key: string): Filled | null => {
    const text = memory.get(FIELD + key);
    return text === undefined ? null : (JSON.parse(text) as Filled);
  };
  const write = (key: string, filled: Omit<Filled, 'html'>): void => {
    const isCounted = isCounting || filled.isCounted;
    // What is undefined is not written down.
    memory.set(FIELD + key, JSON.stringify({ ...filled, html, isCounted: isCounted || undefined }));
  };
  const all = (): Remembered[] =>
    memory.names(FIELD).map((name) => {
      const key = name.slice(FIELD.length);
      return { key, name: nameIn(key), filled: read(key)! };
    });

  /** Finds what is remembered for each field. */
  function findFilled(present: ReadonlyMap<string, Found>): ReadonlyMap<string, Remembered> {
    const remembered = all();
    const exact = new Map(remembered.map((one) => [one.key, one]));
    const found = new Map<string, Remembered>();
    const taken = new Set<string>();
    const take = (key: string, one: Remembered): void => {
      found.set(key, one);
      taken.add(one.key);
    };
    for (const key of present.keys()) {
      const own = exact.get(key);
      if (own && own.filled.html === html) take(key, own);
    }
    for (const [index, { of, isEnough }] of WAYS.entries()) {
      const before = Map.groupBy(remembered, ({ name }) => of(name));
      const now = Map.groupBy(present, ([, one]) => of(one));
      for (const [way, [first, ...others]] of now) {
        const [match, ...more] = before.get(way) ?? [];
        if (!way || others.length > 0 || !match || more.length > 0) continue;
        const [key, one] = first!;
        if (found.has(key) || taken.has(match.key)) continue;
        const { name, filled } = match;
        const isNew = filled.html !== html;
        // In the same version, only with ids that are others each time.
        if (!isNew && (index > 0 || !isMadeUp(name.id) || !isMadeUp(one.id))) continue;
        if (isEnough?.({ ...name, others: filled.others }, one) ?? true) take(key, match);
      }
    }
    return found;
  }

  /** Finds out which fields the page keeps itself. */
  function attribute(present: ReadonlyMap<string, Found>): void {
    if (unkept.size === 0) return;
    const boxes = [...present.values()].filter(({ kind }) => kind === 'checkbox').length;
    let count = all().filter(({ filled }) => filled.keptIn !== undefined).length;
    const noteKept = (key: string, filled: Filled, keptIn: string): void => {
      if (count++ < MOST_KEPT) write(key, { ...filled, keptIn });
      else memory.set(FIELD + key, undefined);
      unkept.delete(key);
    };
    for (const written of writes.values()) {
      const { place } = written;
      if (isQuiet(place)) continue;
      const evidence = examine(written);
      let isForSteps = false;
      for (const [key, places] of unkept) {
        const filled = read(key);
        if (!filled) continue;
        const control = present.get(key)?.control;
        const isAtOnce = written.isAtOnce && (isFilling || isUsed(control));
        const choices = control ? choicesOf(control) : [];
        const group = (control as HTMLInputElement | undefined)?.name ?? '';
        const field = { ...nameIn(key), value: filled.value, choices, group };
        if (evidence.keeps(field, isAtOnce, boxes)) {
          noteKept(key, filled, place);
          isForSteps ||= isAtOnce && typeof filled.value === 'boolean';
        } else if (isAtOnce) unkept.set(key, new Set([...places, place]));
      }
      if (!isForSteps) continue;
      // The first one of a list such as "1,2" was only a number, which could have been a count as well.
      for (const [key, places] of unkept) {
        const filled = read(key);
        if (filled && places.has(place) && typeof filled.value === 'boolean') noteKept(key, filled, place); // prettier-ignore
      }
    }
  }

  const isOver = (key: string, { instead }: Filled): boolean =>
    dates.has(key) && dates.get(key) !== instead;

  /** Fills in what has appeared, and forgets what is gone: when it comes back, such as on another tab of the page, it is new. */
  function settle(): void {
    const present = findControls();
    for (const key of shown.keys()) if (!present.has(key)) shown.delete(key);
    const isStarting = !isFollowing() && !isActing;
    const isLooking = [...present.keys()].some((key) => isStarting || waiting.has(key) || !shown.has(key)); // prettier-ignore
    if (!isLooking) return;
    const filledIn = findFilled(present);
    const before = new Map([...present].map(([key, { control }]) => [key, valueOf(control)]));
    const toFill = new Map<string, Value>();
    const disputed = new Map<string, Value>();
    /** What has another name by now, or is from another version. */
    const moved: { from: string; key: string; filled: Omit<Filled, 'html'> }[] = [];
    for (const key of present.keys()) {
      if (shown.has(key) && !isStarting && !waiting.has(key)) continue;
      const now = before.get(key)!;
      shown.set(key, now);
      const { control, others } = present.get(key)!;
      const date = dateByPage(control);
      if (date !== null && !dates.has(key)) dates.set(key, date);
      const found = filledIn.get(key);
      if (!found) continue;
      const { value, html: version, keptIn } = found.filled;
      const isNew = version !== html;
      const isKept = keptIn !== undefined && (!isNew || local.hasRead(keptIn));
      if (isNew || found.key !== key) {
        // Where the page has kept it before, this version does not look.
        const filled = { ...found.filled, others, keptIn: isNew && !isKept ? undefined : keptIn };
        moved.push({ from: found.key, key, filled });
      }
      if (isSame(value, now) || isOver(key, found.filled)) continue;
      if (!isKept) toFill.set(key, value);
      else if (isNew) disputed.set(key, value);
    }
    for (const { from } of moved) memory.set(FIELD + from, undefined);
    for (const { key, filled } of moved) write(key, filled);
    for (const [key, value] of inOtherPlaces(present, filledIn, disputed)) toFill.set(key, value); // prettier-ignore
    if (toFill.size > 0) fill(present, before, toFill);
  }

  /**
   * In a new version, a page that keeps its steps by their number shows the ticks of others. Then the words count, and not the number. But that has to be proved: a page can also have begun
   * anew, such as on another day.
   */
  function inOtherPlaces(
    present: ReadonlyMap<string, Found>,
    filledIn: ReadonlyMap<string, Remembered>,
    disputed: ReadonlyMap<string, Value>,
  ): ReadonlyMap<string, Value> {
    if (disputed.size === 0) return new Map();
    const movedIds = new Set(
      [...filledIn].flatMap(([key, { name }]) => (name.id && name.id !== present.get(key)!.id ? [name.id] : [])), // prettier-ignore
    );
    const sections = new Set([...disputed.keys()].map((key) => present.get(key)!.section));
    const missing = [...disputed.values()].filter((value) => value === true).length;
    const strangers = [...present].filter(([key]) => !filledIn.has(key));
    const ticked = strangers.filter(
      ([, one]) => one.kind === 'checkbox' && isTickedByScript(one.control),
    );
    const unticked = [...disputed].filter(([key, value]) => value === false && isTicked(present.get(key)!.control)); // prettier-ignore
    // It has the number that another step had before, or there are as many as are missing among the others.
    const wrong = ticked.filter(([, { id, section }]) =>
      id ? movedIds.has(id) : ticked.length + unticked.length === missing && sections.has(section),
    );
    const said = new Set([...disputed.values()].filter((value) => typeof value === 'string' && value !== '')); // prettier-ignore
    const words = strangers.filter(([, { kind, control }]) => kind === 'text' && said.has(valueOf(control))); // prettier-ignore
    if (wrong.length + words.length + unticked.length === 0) return new Map();
    return new Map<string, Value>([
      ...disputed,
      ...wrong.map(([key]) => [key, false] as const),
      ...words.map(([key]) => [key, ''] as const),
    ]);
  }

  function fill(
    present: ReadonlyMap<string, Found>,
    before: ReadonlyMap<string, Value>,
    toFill: ReadonlyMap<string, Value>,
  ): void {
    onFill();
    isFilling = true;
    const earlier = writes;
    writes = new Map();
    const counted: boolean[] = [];
    for (const [key, value] of toFill) {
      const count = (tries.get(key) ?? 0) + 1;
      tries.set(key, count);
      if (count > MOST_TRIES) continue;
      // The page may have drawn everything anew with the one before.
      const given = present.get(key)!.control;
      const control = given.isConnected ? given : findAgain(key);
      if (!control) continue;
      const isSilent = isLooping || (isCounting && typeof value === 'boolean');
      const tick = (): void => {
        if (fillIn(control, value, isSilent)) waiting.delete(key);
        else waiting.add(key);
      };
      if (value === true && counted.length < 2) counted.push(hasCountedIn(tick));
      else tick();
      if (isSilent) untold.add(key);
      unkept.set(key, new Set());
    }
    if (counted.length > 0 && counted.every(Boolean)) putRight();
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
  /**
   * Whether the page has counted something up because of that. A page that counts what is ticked begins with one again, which is less than what it has kept, and a page that counts what is left
   * goes down with the second one. One that only keeps its points goes on from there.
   */
  function hasCountedIn(act: () => void): boolean {
    const whole = writes;
    writes = new Map();
    act();
    const hasCounted = [...writes.values()].some((written) => examine(written).hasCounted);
    for (const [place, one] of writes) {
      const first = whole.get(place);
      whole.set(place, first ? { ...one, before: first.before } : one);
    }
    writes = whole;
    return hasCounted;
  }
  /** The points are as before filling in again. From the next time on, the page hears nothing of that. */
  function putRight(): void {
    isCounting = true;
    for (const written of writes.values()) {
      if (examine(written).hasCounted) memory.set(`l:${written.place}`, written.before);
    }
    for (const { key, filled } of all()) if (filled.html === html) write(key, filled);
    onCounted();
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
      const { control, others } = one;
      if (isUsed(control)) untold.delete(key);
      // It draws everything anew, and does not know this one.
      const isForgotten = filled !== null && untold.has(key) && hasUsedField;
      if (isForgotten && !isSame(filled.value, value)) {
        fillIn(control, filled.value, true);
        continue;
      }
      if (isSame(before, value)) {
        // The page has decided otherwise, such as when it was reset.
        const isOutdated = filled?.keptIn !== undefined && !isSame(filled.value, value);
        if (isOutdated && isFollowing() && !isLooping) write(key, { ...filled, value });
        continue;
      }
      changed.push(one);
      shown.set(key, value);
      waiting.delete(key);
      const isNote = isForNotes(control) || undefined;
      write(key, { ...filled, value, others, isNote, instead: dates.get(key) });
      if (filled?.keptIn === undefined) unkept.set(key, new Set());
    }
    if (
      pressed &&
      changed.length > 0 &&
      isForAll(pressed) &&
      changed.every(({ control }) => isEmpty(control))
    ) {
      // Also what is on other tabs of the page.
      const kinds = new Set(changed.map(({ kind }) => kind));
      for (const { key, name } of all()) {
        if (!present.has(key) && kinds.has(name.kind)) memory.set(FIELD + key, undefined);
      }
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
  let lookedAt = 0;
  /** With time for the page to fill in first what it keeps. */
  function appear(): void {
    clearTimeout(timer);
    const isKeeping = memory.names('l:').length > 0;
    // A page can also draw a field anew for each picture of an animation.
    const delay = Math.max(isKeeping ? OWN_START : 0, lookedAt + REST - Date.now());
    const act = (): void => {
      lookedAt = Date.now();
      settle();
    };
    if (delay > 0) timer = window.setTimeout(act, delay);
    else act();
  }

  return {
    /** What the page writes into its `localStorage`. */
    noteWrite(place: string, after: string | undefined, before: string | undefined): void {
      const time = Date.now() - actedAt;
      if (!isFilling && time > AFTER) {
        if (hasStarted) quiet.set(place, (quiet.get(place) ?? 0) + 1);
        return;
      }
      const first = writes.get(place);
      const isAtOnce = isFilling || time < AT_ONCE || first?.isAtOnce === true;
      writes.set(place, { place, before: first ? first.before : before, after, isAtOnce });
    },
    /** Whether this is something that the page writes again and again without him. */
    isQuiet,
    /** He is about to use this. */
    noteAction(target: EventTarget | null): void {
      // What the page has written because of the one before.
      if (writes.size > 0 && unkept.size > 0) attribute(findNow());
      writes = new Map();
      [hasTouched, isActing, actedAt] = [true, true, Date.now()];
      const field = noteUse(target);
      const button =
        target instanceof Element ? target.closest('button,a,[role=button],input') : null;
      hasUsedField = field !== null;
      pressed = field
        ? ''
        : ((button as HTMLInputElement | null)?.value ?? '') + (button?.textContent ?? '');
    },
    look,
    start(given: LocalStorage): void {
      local = given;
      for (const { name, filled } of all()) {
        noteRepeated(name);
        isCounting ||= filled.isCounted === true;
      }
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
        if (filled && filled.keptIn === undefined && !isOver(key, filled)) toFill.set(key, filled.value); // prettier-ignore
      }
      tries.clear();
      if (toFill.size > 0) fill(present, before, toFill);
    },
  };
}
