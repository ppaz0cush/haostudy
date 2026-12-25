/** Every text is a single word that exists only once, so that it can be found again. Reviews are found by their id. */
export const WORD = /«\w+»|\brev_\w+/g;

export const wordsIn = (value: unknown): Set<string> =>
  new Set(JSON.stringify(value)?.match(WORD) ?? []);

export const without = (words: ReadonlySet<string>, others: ReadonlySet<string>): string[] =>
  [...words].filter((word) => !others.has(word));

/** When it has appeared: by typing it, or by bringing back what was given up before. */
interface Origin {
  /** The tab or program. */
  writer: string;
  at: number;
}

/** What was typed in a history, and what of that nobody needs to find any more. */
export class TypedWords {
  readonly #origins = new Map<string, Origin>();
  readonly #dispensable = new Set<string>();
  #count = 0;

  /** A new word. It counts once it was handed over (`add`). */
  invent(kind: string): string {
    return `«${kind}${++this.#count}»`;
  }

  add(words: Iterable<string>, origin: Origin): void {
    for (const word of words) {
      const isWantedAgain = this.#dispensable.delete(word);
      if (isWantedAgain || !this.#origins.has(word)) this.#origins.set(word, origin);
    }
  }

  /** The user has replaced them on purpose, or they were lost in a way that nobody can prevent. */
  release(words: Iterable<string>): void {
    for (const word of words) this.#dispensable.add(word);
  }

  originOf(word: string): Origin | undefined {
    return this.#origins.get(word);
  }

  missingIn(found: ReadonlySet<string>): string[] {
    return [...this.#origins.keys()].filter(
      (word) => !this.#dispensable.has(word) && !found.has(word),
    );
  }

  get size(): number {
    return this.#origins.size;
  }
}
