import { isAlmostSame, mergeTexts } from '@/domain/remembered';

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
  /** What the server had in the place of these, as far as the page has heard. */
  basesOf: (changes: Changes) => Texts;
  /** These are on their way, and nobody knows yet whether they arrive. */
  noteSent: (changes: Changes) => void;
  /** The server has these now. */
  noteSaved: (changes: Changes) => void;
  /** Takes in what the server has, and returns the names of what is different here after that, unless it is only another time. What was changed here and there is brought together. */
  takeIn: (texts: Texts) => string[];
}

export function createMemory(given: Texts, onChange: (name: string) => void): Memory {
  let saved = new Map(Object.entries(given));
  const now = new Map(saved);
  /** What was sent without an answer. When the server has exactly that, it is from here, and not from somebody else. */
  const sent = new Map<string, (string | null)[]>();
  const put = (into: Map<string, string>, name: string, text: string | null | undefined): void => {
    if (text === undefined || text === null) into.delete(name);
    else into.set(name, text);
  };
  return {
    get: (name) => now.get(name),
    set: (name, text) => {
      if (now.get(name) === text) return;
      put(now, name, text);
      onChange(name);
    },
    names: (beginning) => [...now.keys()].filter((name) => name.startsWith(beginning)),
    changes: () =>
      Object.fromEntries(
        [...new Set([...now.keys(), ...saved.keys()])].flatMap((name) => {
          const text = now.get(name);
          return text === saved.get(name) ? [] : [[name, text ?? null]];
        }),
      ),
    basesOf: (changes) =>
      Object.fromEntries(
        Object.keys(changes).flatMap((name) => {
          const text = saved.get(name);
          return text === undefined ? [] : [[name, text]];
        }),
      ),
    noteSent: (changes) => {
      for (const [name, text] of Object.entries(changes)) {
        sent.set(name, [...(sent.get(name) ?? []), text]);
      }
    },
    noteSaved: (changes) => {
      sent.clear();
      for (const [name, text] of Object.entries(changes)) put(saved, name, text);
    },
    takeIn: (texts) => {
      const theirs = new Map(Object.entries(texts));
      for (const [name, mine] of sent) {
        const text = theirs.get(name) ?? null;
        if (mine.includes(text)) put(saved, name, text);
      }
      sent.clear();
      const names = new Set([...now.keys(), ...saved.keys(), ...theirs.keys()]);
      const changed = [...names].filter((name) => {
        const before = now.get(name);
        const merged = mergeTexts(saved.get(name), before, theirs.get(name));
        put(now, name, merged);
        return !isAlmostSame(before, merged);
      });
      saved = theirs;
      return changed;
    },
  };
}
