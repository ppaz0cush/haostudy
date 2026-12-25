export interface Random {
  /** From 0 up to, but not including 1. */
  next: () => number;
  /** A whole number from 0 up to, but not including `limit`. */
  below: (limit: number) => number;
  chance: (probability: number) => boolean;
  pick: <T>(list: readonly T[]) => T | undefined;
}

/** Numbers that look random, but are always the same for the same seed ("mulberry32"). */
export function createRandom(seed: string): Random {
  let state = 0;
  for (const letter of seed) state = Math.imul(state ^ letter.codePointAt(0)!, 0x9e3779b1);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (limit: number) => Math.floor(next() * limit);
  return {
    next,
    below,
    chance: (probability) => next() < probability,
    pick: (list) => list[below(list.length)],
  };
}
