import { loadTypeScript } from '../../tools/typescript.ts';
import { expect, test } from '../e2e/fixtures';

/**
 * What the requests of the app cost on the server. Cloudflare's free plan stops a request after 10 ms of CPU. Its
 * computers are slower than this one, so a request has to be clearly below that here.
 */
const CPU_LIMIT = {
  demo: 4,
  // It has a text of 100 pages. Cloudflare tolerates more than the limit now and then, but not all the time.
  stress: 6,
};
/** An AI rarely sends as much as it may. When such a request is stopped nothing was saved, and it sends less. */
const RARE = 'AI, at most';
const RARE_LIMIT = 8;
/**
 * An AI may read everything that there is, one after the other, and the free plan allows 5 million rows a day. Which pages lead to a concept is found among all pages with links or
 * drawings (`server/uses`), so this grows with them: with 2,200 concepts, reading all of them takes nearly a whole day's amount.
 */
const ONE_BY_ONE = 'AI: a concept with everything';
const MOST_ROWS = { demo: 500, stress: 2_200 };
const RUNS = 15;
/** Something that happens once may have been slow for any reason. */
const ENOUGH = 5;

type Cost = Record<'cpu' | 'rowsRead' | 'rowsWritten' | 'sent' | 'received', number> &
  Record<'action' | 'request', string>;

/** The time without what other programs on this computer add. */
const typical = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 4)]!;

for (const dataset of ['demo', 'stress'] as const) {
  test(`requests with the ${dataset} data`, async ({ server }) => {
    test.setTimeout(300_000);
    const { measureCosts } = await loadTypeScript<{
      measureCosts: (dataset: string, runs: number, d1?: object) => Promise<Cost[]>;
    }>('src/data/testing-costs.ts');
    const keyOf = ({ action, request }: Cost) => `${action.padEnd(36)} ${request.padEnd(48)}`;
    const times = Map.groupBy(await measureCosts(dataset, RUNS), keyOf);
    const rows = Map.groupBy(await measureCosts(dataset, 2, server.db), keyOf);

    const lines = [...times].map(([key, costs]) => {
      const counted = rows.get(key) ?? [];
      const largest = (list: Cost[], name: keyof Cost) =>
        Math.max(0, ...list.map((cost) => Number(cost[name])));
      const cpu = costs.map((cost) => cost.cpu);
      const limit = key.startsWith(RARE) ? RARE_LIMIT : CPU_LIMIT[dataset];
      return {
        key,
        isSlow: costs.length >= ENOUGH && typical(cpu) > limit,
        readsTooMuch:
          // Not the first one, which also notes what was stored before it.
          key.startsWith(ONE_BY_ONE) && counted.at(-1)!.rowsRead > MOST_ROWS[dataset],
        text: [
          `${costs.length}`.padStart(5),
          ...[cpu[0]!, typical(cpu), Math.max(...cpu)].map((time) => time.toFixed(1).padStart(7)),
          `${largest(counted, 'rowsRead')}`.padStart(8),
          `${largest(counted, 'rowsWritten')}`.padStart(8),
          (largest(costs, 'sent') / 1000).toFixed(1).padStart(8),
          (largest(costs, 'received') / 1000).toFixed(1).padStart(8),
        ].join(''),
      };
    });
    const total = [...rows.values()].flat().filter(({ action }) => action === 'Import');
    const sum = (name: 'rowsRead' | 'rowsWritten') =>
      total.reduce((all, cost) => all + cost[name], 0);
    process.stdout.write(
      [
        `\n${'With the '.concat(dataset, ' data').padEnd(85)} times  first  usual  worst    read written kB sent kB recv`,
        ...lines.map(({ key, text }) => key + text),
        `The import reads ${sum('rowsRead')} and writes ${sum('rowsWritten')} rows in ${total.length} requests.\n`,
      ].join('\n'),
    );
    expect(lines.filter(({ isSlow }) => isSlow).map(({ key }) => key)).toEqual([]);
    expect(lines.filter(({ readsTooMuch }) => readsTooMuch).map(({ text }) => text)).toEqual([]);
  });
}
