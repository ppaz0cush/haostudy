import {
  CONTROLS,
  fillIn,
  findControls,
  isSame,
  isUntouched,
  nameIn,
  valueOf,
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
  /** What the page has written into its `localStorage` at the same time: it keeps this itself then. */
  keptIn?: string;
}

const FIELD = 'f:';
/** What the page had in its `localStorage` when he has filled in something for the last time, as a checksum. */
const SEAL = 's:';

/** How long a page may take to fill in itself what it has kept. */
const OWN_START = 100;

/** How long it may take after it was loaded until it shows what it shows. */
const START = 1_000;
/** A page can refuse what is filled in, and draw everything anew each time. */
const MOST_TRIES = 5;

/**
 * For pages that keep nothing themselves: what he ticks, chooses and writes is remembered, and filled in the next time. Until he touches something, and while
 * its scripts start, the page follows the memory. From then on, the memory follows the page, so that its own "Reset" works. Only what appears for the first time is still filled in.
 */
export function createFields(
  memory: Memory,
  { html, local }: { html: string; local: LocalStorage },
) {
  /** What is on the page and was filled in already, with what it says. */
  const shown = new Map<string, Value>();
  const tries = new Map<string, number>();
  let hasTouched = false;
  let hasStarted = false;
  /** Whether the page decides by now. Some pages draw everything anew a moment after they were loaded, and he can be faster than that. */
  const isFollowing = (): boolean => hasTouched && hasStarted;
  /** From his click until what has changed by that is noted. */
  let isActing = false;
  /** What he has changed with his last click. */
  let latest = new Set<string>();

  const read = (key: string): Filled | null => {
    const text = memory.get(FIELD + key);
    return text === undefined ? null : (JSON.parse(text) as Filled);
  };
  const write = (key: string, filled: Filled): void =>
    memory.set(FIELD + key, JSON.stringify(filled));

  /** What is remembered for it under another name, when the HTML was replaced, or when its ids are others each time. */
  const findAgain = (one: Found, present: ReadonlyMap<string, Found>): string | null => {
    const keys = memory.names(FIELD).map((name) => name.slice(FIELD.length));
    const others = keys
      .filter((key) => !present.has(key))
      .map((key) => ({ key, ...nameIn(key) }))
      .filter(({ kind }) => kind === one.kind);
    const only = (isIt: (name: Name) => boolean): string | null => {
      const matches = others.filter(isIt);
      const isAlone = [...present.values()].filter(
        (other) => other.kind === one.kind && isIt(other),
      );
      return matches.length === 1 && isAlone.length === 1 ? matches[0]!.key : null;
    };
    const isNew = (key: string | null) => key !== null && read(key)?.html !== html;
    const { id, label, section } = one;
    const inSection =
      label && only((name) => name.label === label && name.section === section && name.count === one.count); // prettier-ignore
    if (inSection) return inSection;
    const byLabel = label ? only((name) => name.label === label) : null;
    if (isNew(byLabel)) return byLabel;
    // With other words, it can be another step that has got this number.
    const byId = id ? only((name) => name.id === id) : null;
    return isNew(byId) && isSimilar(nameIn(byId!).label, label) ? byId : null;
  };

  /** Whether the page fills it in itself. Then that counts, and not what is remembered here. */
  const isPagesOwn = (
    { control }: Found,
    { keptIn }: Filled,
    present: ReadonlyMap<string, Found>,
  ) => {
    if (keptIn !== undefined && local.hasRead(keptIn) && !forgets(keptIn, present)) return true;
    return local.hasFound() && !isUntouched(control);
  };
  /** Whether it has kept something else there, such as how many steps are done: nothing has changed it since, and nothing is filled in from it. */
  const forgets = (keptIn: string, present: ReadonlyMap<string, Found>): boolean => {
    const kept = memory.get(`l:${keptIn}`);
    if (kept === undefined || memory.get(SEAL + keptIn) !== checksumOf(kept)) return false;
    return [...present].every(([key, { control }]) => {
      const filled = read(key);
      return filled?.keptIn !== keptIn || isUntouched(control);
    });
  };

  /** Fills in what has appeared, and forgets what is gone: when it comes back, such as on another tab of the page, it is new. */
  function settle(): void {
    const present = findControls();
    for (const key of shown.keys()) if (!present.has(key)) shown.delete(key);
    const isStarting = !isFollowing() && !isActing;
    const fresh = [...present].filter(([key]) => isStarting || !shown.has(key));
    // All at once, because filling in the first one can already change what the page keeps.
    const toFill = fresh.flatMap(([key, one]) => {
      let filled = read(key);
      const before = filled ? null : findAgain(one, present);
      if (before !== null) {
        filled = { ...read(before)!, html };
        memory.set(FIELD + before, undefined);
        write(key, filled);
      }
      shown.set(key, valueOf(one.control));
      const isDone = !filled || isSame(filled.value, valueOf(one.control));
      return isDone || isPagesOwn(one, filled!, present) ? [] : [{ key, value: filled!.value }];
    });
    for (const { key, value } of toFill) {
      const count = (tries.get(key) ?? 0) + 1;
      tries.set(key, count);
      if (count > MOST_TRIES) continue;
      // The page may have drawn everything anew with the one before.
      const control = findControls().get(key)?.control;
      if (control) fillIn(control, value);
    }
    if (toFill.length === 0) return;
    const after = findControls();
    for (const { key } of toFill) {
      const control = after.get(key)?.control;
      if (control) shown.set(key, valueOf(control));
    }
  }

  /** Remembers what is different since the last time. */
  function look(): void {
    const [keptIn] = local.takeWritten();
    for (const [key, { control }] of findControls()) {
      const before = shown.get(key);
      // Something new is filled in first.
      if (before === undefined) continue;
      const value = valueOf(control);
      const filled = read(key);
      if (!isSame(before, value)) {
        shown.set(key, value);
        latest.add(key);
      } else if (!(latest.has(key) && keptIn !== undefined)) {
        // The page has decided otherwise, such as when it keeps this itself and was reset.
        const isOutdated = isFollowing() && filled !== null && !isSame(filled.value, value);
        if (!isOutdated) continue;
      }
      const place = keptIn ?? filled?.keptIn;
      write(key, { value, html, ...(place !== undefined && { keptIn: place }) });
    }
    // When it has only thrown away what it has kept, that was a reset, and nothing was filled in.
    if (keptIn !== undefined && latest.size > 0) {
      memory.set(SEAL + keptIn, checksumOf(memory.get(`l:${keptIn}`)));
    }
    isActing = false;
    settle();
  }

  let timer = 0;
  /** With time for the page to fill in first what it keeps. */
  const appear = (): void => {
    clearTimeout(timer);
    if (memory.names('l:').length === 0) settle();
    else timer = window.setTimeout(settle, OWN_START);
  };

  return {
    start(): void {
      appear();
      // Some pages only begin when their pictures are there.
      const whenLoaded = (): void => {
        setTimeout(appear);
        setTimeout(() => (hasStarted = true), START);
      };
      if (document.readyState === 'complete') whenLoaded();
      else window.addEventListener('load', whenLoaded);
      new MutationObserver((changes) => {
        const isField = ({ addedNodes }: MutationRecord) =>
          Array.from(addedNodes).some(
            (node) =>
              node instanceof Element && (node.matches(CONTROLS) || node.querySelector(CONTROLS)),
          );
        if (changes.some(isField)) appear();
      }).observe(document.documentElement, { childList: true, subtree: true });
      // What the page does by itself is no wish of his.
      let later = 0;
      const notice = (event: Event): void => {
        if (!event.isTrusted) return;
        [hasTouched, isActing] = [true, true];
        latest = new Set();
        setTimeout(look);
        // Some pages write down a moment later what they keep.
        clearTimeout(later);
        later = window.setTimeout(look, 300);
      };
      for (const type of ['click', 'input', 'change', 'keyup']) {
        window.addEventListener(type, notice, { capture: true, passive: true });
      }
    },
    /** Something was changed on another computer. */
    follow(names: readonly string[]): void {
      const present = findControls();
      for (const name of names) {
        const key = name.slice(FIELD.length);
        const filled = name.startsWith(FIELD) ? read(key) : null;
        const control = present.get(key)?.control;
        if (!filled || !control) continue;
        fillIn(control, filled.value);
        shown.set(key, valueOf(control));
      }
    },
  };
}

/** Whether at least half of the words are the same. */
function isSimilar(before: string, now: string): boolean {
  const [a, b] = [before, now].map((text) => new Set(text.split(' ')));
  const common = [...a!].filter((word) => b!.has(word)).length;
  return before === now || common * 2 >= Math.max(a!.size, b!.size);
}

function checksumOf(text: string | undefined): string {
  if (text === undefined) return '';
  let sum = 0;
  for (let index = 0; index < text.length; index++) {
    sum = (Math.imul(sum, 31) + text.charCodeAt(index)) | 0;
  }
  return `${text.length}.${(sum >>> 0).toString(36)}`;
}
