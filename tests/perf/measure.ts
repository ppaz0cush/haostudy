import type { Page } from '@playwright/test';
import { expect, test } from '../e2e/fixtures';

export const RUNS = 9;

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
