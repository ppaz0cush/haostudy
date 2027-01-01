import { mergeTexts } from './merge';
import type { Memory } from './memory';

/** What is behind a `Storage`. */
interface Shelf {
  get: (name: string) => string | undefined;
  set: (name: string, text: string | undefined) => void;
  names: () => string[];
}

/** What behaves like `localStorage`, also in `localStorage.theme = 'dark'`, `Object.keys(localStorage)` and `'theme' in localStorage`. */
function createStorage({ get, set, names }: Shelf): Storage {
  // A page can give it anything, such as a number, and `localStorage` makes a text of it.
  const own = {
    getItem: (name: unknown) => get(String(name)) ?? null,
    setItem: (name: unknown, text: unknown) => set(String(name), String(text)),
    removeItem: (name: unknown) => set(String(name), undefined),
    clear: () => {
      for (const name of names()) set(name, undefined);
    },
    key: (index: number) => names()[index] ?? null,
  };
  const isOwn = (name: PropertyKey): name is keyof typeof own => Object.hasOwn(own, name);
  // Without `Storage`, a page that asks for `instanceof` would take it for something else.
  return new Proxy(Object.create(Storage.prototype) as Storage, {
    get: (target, name) => {
      if (name === 'length') return names().length;
      if (isOwn(name)) return own[name];
      return typeof name === 'string' && get(name) !== undefined
        ? get(name)
        : (Reflect.get(Object.prototype, name, target) as unknown);
    },
    set: (_, name, text) => {
      set(String(name), String(text));
      return true;
    },
    has: (target, name) => get(String(name)) !== undefined || name in target,
    deleteProperty: (_, name) => {
      set(String(name), undefined);
      return true;
    },
    ownKeys: () => names(),
    getOwnPropertyDescriptor: (_, name) => {
      const value = get(String(name));
      return value === undefined
        ? undefined
        : { value, writable: true, enumerable: true, configurable: true };
    },
  });
}

const LOCAL = 'l:';

/** What the page has done with its `localStorage`, for `fields.ts`. */
export interface LocalStorage {
  storage: Storage;
  /** Whether it has asked for this. */
  hasRead: (name: string) => boolean;
  /** Whether it has found anything there. */
  hasFound: () => boolean;
  /** What it has changed since this was asked the last time. A note of the time alone does not count. */
  takeWritten: () => string[];
}

/** When something happened. Many pages note that with each click, also those that keep nothing else. */
const TIMES = /\d{10,}|\d{4}-\d\d-\d\d[T\d:.Z+-]*/g;

export function createLocalStorage(memory: Memory): LocalStorage {
  /**
   * What the page has read or written last. Most pages read everything once, and write all of it with each click. What came from another computer in between is not in there, and must not be
   * lost because of that.
   */
  const known = new Map<string, string | undefined>();
  const written = new Set<string>();
  let hasFound = false;
  const storage = createStorage({
    get: (name) => {
      const text = memory.get(LOCAL + name);
      known.set(name, text);
      if (text !== undefined) hasFound = true;
      return text;
    },
    set: (name, text) => {
      const before = memory.get(LOCAL + name);
      const base = known.has(name) ? known.get(name) : before;
      known.set(name, text);
      if (before?.replace(TIMES, '') !== text?.replace(TIMES, '')) written.add(name);
      memory.set(LOCAL + name, mergeTexts(base, text, before));
    },
    names: () => memory.names(LOCAL).map((name) => name.slice(LOCAL.length)),
  });
  return {
    storage,
    hasRead: (name) => known.has(name),
    hasFound: () => hasFound,
    takeWritten: () => {
      const names = [...written];
      written.clear();
      return names;
    },
  };
}

/** Only for as long as the page is open: there is no place for it that other pages could not read. */
export function createSessionStorage(): Storage {
  const texts = new Map<string, string>();
  return createStorage({
    get: (name) => texts.get(name),
    set: (name, text) => {
      if (text === undefined) texts.delete(name);
      else texts.set(name, text);
    },
    names: () => [...texts.keys()],
  });
}
