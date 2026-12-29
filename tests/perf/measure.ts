import type { Page } from '@playwright/test';
import { expect, test } from '../e2e/fixtures';

export const RUNS = 9;

/** From Vietnam, a request to Cloudflare and its database takes about this long. */
const LATENCY = 150;

export async function moveServerFarAway(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: LATENCY,
    downloadThroughput: 50e6 / 8,
    uploadThroughput: 20e6 / 8,
  });
}

type Condition = { selector: string; text?: string; count?: number };

/**
 * Time from an input event until the frame that shows its effect, which is what a person
 * perceives. Returns the median and the worst of several runs.
 */
export async function timeToFrame(
  page: Page,
  event: 'keydown' | 'input' | 'click' | 'contextmenu',
  shown: Condition,
  act: () => Promise<void>,
): Promise<number> {
  await page.evaluate(
    ({ type, selector, text, count }) => {
      const isShown = () => {
        const matches = [...document.querySelectorAll(selector)].filter(
          (element) => !text || element.textContent?.includes(text),
        );
        return count === undefined ? matches.length > 0 : matches.length === count;
      };
      (window as { timeToFrame?: Promise<number> }).timeToFrame = new Promise((resolve) => {
        window.addEventListener(
          type,
          ({ timeStamp }) => {
            const check = () => {
              if (!isShown()) return requestAnimationFrame(check);
              resolve(performance.now() - timeStamp);
            };
            requestAnimationFrame(check);
          },
          { once: true, capture: true },
        );
      });
    },
    { type: event, ...shown },
  );
  await act();
  return page.evaluate(() => (window as unknown as { timeToFrame: Promise<number> }).timeToFrame);
}

/**
 * The time that scripts take for each step of a movement. The browser of these tests only draws 60 frames a second, so frames cannot tell
 * whether a step fits into the 5 ms that one has on the user's screen. The rest of them belongs to the browser, which has to draw it.
 */
export async function scriptPerStep(
  page: Page,
  steps: number,
  act: (step: number) => Promise<void>,
): Promise<number> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const read = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    return metrics.find(({ name }) => name === 'ScriptDuration')!.value * 1000;
  };
  const before = await read();
  for (let step = 0; step < steps; step++) await act(step);
  // The last step may still be on its way to the screen.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  const time = (await read()) - before;
  await cdp.detach();
  return time / steps;
}

export function report(name: string, times: number[], limit: number): void {
  const sorted = times.toSorted((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const worst = sorted.at(-1)!;
  test.info().annotations.push({ type: 'median', description: `${median.toFixed(1)} ms` });
  process.stdout.write(
    `${name.padEnd(46)} median ${median.toFixed(1).padStart(6)} ms   worst ${worst.toFixed(1).padStart(6)} ms   target ${limit} ms\n`,
  );
  expect(median, name).toBeLessThan(limit);
}
