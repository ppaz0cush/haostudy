import { mergeTexts } from './merge';

/** What a page remembers: texts with names. Those of its `localStorage` begin with "l:", those of its fields with "f:" (`fields.ts`). */
export type Texts = Record<string, string>;
/** Null takes one away. */
export type Changes = Record<string, string | null>;

/** What the page has now, and what the server has. The difference is what has to be saved. */
export interface Memory {
  get: (name: string) => string | undefined;
  set: (name: string, text: string | undefined) => void;
  names: (beginning: string) => string[];
  changes: () => Changes;
  /** The server has these now. */
  noteSaved: (changes: Changes) => void;
  /** Takes in what the server has, and returns the names of what is different here after that. What was changed here and there is brought together. */
  takeIn: (texts: Texts) => string[];
}

export function createMemory(given: Texts, onChange: () => void): Memory {
  let saved = new Map(Object.entries(given));
  const now = new Map(saved);
  const put = (name: string, text: string | undefined): void => {
    if (text === undefined) now.delete(name);
    else now.set(name, text);
  };
  return {
    get: (name) => now.get(name),
    set: (name, text) => {
      if (now.get(name) === text) return;
      put(name, text);
      onChange();
    },
    names: (beginning) => [...now.keys()].filter((name) => name.startsWith(beginning)),
    changes: () =>
      Object.fromEntries(
        [...new Set([...now.keys(), ...saved.keys()])].flatMap((name) => {
          const text = now.get(name);
          return text === saved.get(name) ? [] : [[name, text ?? null]];
        }),
      ),
    noteSaved: (changes) => {
      for (const [name, text] of Object.entries(changes)) {
        if (text === null) saved.delete(name);
        else saved.set(name, text);
      }
    },
    takeIn: (texts) => {
      const theirs = new Map(Object.entries(texts));
      const names = new Set([...now.keys(), ...saved.keys(), ...theirs.keys()]);
      const changed = [...names].filter((name) => {
        const before = now.get(name);
        const merged = mergeTexts(saved.get(name), before, theirs.get(name));
        put(name, merged);
        return merged !== before;
      });
      saved = theirs;
      return changed;
    },
  };
}
