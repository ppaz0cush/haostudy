import { expect, it } from 'vitest';
import { simulate, type Result } from './simulate';

/**
 * Random histories, to find what nobody thought of. Several tabs on two computers and a program write, delete, undo, go offline and
 * crash, against the real server. At the end, every text that was ever typed must still be somewhere.
 *
 *     npx vitest run src/data/simulation                  always the same few, as part of `npm run check`
 *     HISTORIES=500 npx vitest run src/data/simulation    so many new ones, about two in a second
 *     SEED=123 npx vitest run src/data/simulation         this one again
 *     SEED=123 WORD=title4 npx vitest run …               and where this word or id is in the meantime
 */
const { SEED, HISTORIES, WORD } = process.env;
const KNOWN_SEEDS = [1, 2, 3, 4, 5];
/** One takes half a second, but other work may keep the computer busy. A history that is given up disturbs the next ones. */
const TIMEOUT = 120_000;

function chooseSeeds(): number[] {
  if (SEED) return [Number(SEED)];
  if (!HISTORIES) return KNOWN_SEEDS;
  const first = Math.floor(Math.random() * 1_000_000_000);
  return Array.from({ length: Number(HISTORIES) }, (_, index) => first + index);
}

const explain = (seed: number, { problems, lines }: Result): string =>
  [
    ...problems,
    '',
    'This is what has happened (seconds, who, what, + typed or visible again, - not visible any more):',
    ...lines,
    '',
    `To repeat it: SEED=${seed} npx vitest run src/data/simulation`,
  ].join('\n');

it.each(chooseSeeds())(
  'loses nothing in history %i',
  async (seed) => {
    const result = await simulate(seed, WORD);
    if (result.problems.length > 0) throw new Error(explain(seed, result));
  },
  TIMEOUT,
);

it.skipIf(SEED ?? HISTORIES)(
  'repeats a history exactly, so that a mistake can be found',
  async () => {
    const [first, second] = [await simulate(1), await simulate(1)];
    expect(second).toEqual(first);
  },
  TIMEOUT,
);
