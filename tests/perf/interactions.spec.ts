import type { Page } from '@playwright/test';
import { centerOf, emptySpot, expect, node, openBoard, test } from '../e2e/fixtures';

/**
 * Measures the interactions that must feel immediate, on a production build with the complete
 * demo workspace: `npm run test:perf`. The limits are the product's targets in milliseconds.
 */
const RUNS = 9;

type Condition = { selector: string; text?: string; count?: number };

/**
 * Time from an input event until the frame that shows its effect, which is what a person
 * perceives. Returns the median and the worst of several runs.
 */
async function timeToFrame(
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

function report(name: string, times: number[], limit: number): void {
  const sorted = times.toSorted((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const worst = sorted.at(-1)!;
  test.info().annotations.push({ type: 'median', description: `${median.toFixed(1)} ms` });
  process.stdout.write(
    `${name.padEnd(46)} median ${median.toFixed(1).padStart(6)} ms   worst ${worst.toFixed(1).padStart(6)} ms   target ${limit} ms\n`,
  );
  expect(median, name).toBeLessThan(limit);
}

test('creating a concept on a board', async ({ page }) => {
  await openBoard(page, 'interview-big-picture');
  const canvas = (await page.locator('.react-flow').boundingBox())!;
  const times: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    // Above the board's content, where neither nodes nor notifications are in the way.
    await page.mouse.dblclick(canvas.x + 40 + run * 120, canvas.y + 16);
    await page.keyboard.type(`Measured concept ${run}`);
    times.push(
      await timeToFrame(
        page,
        'keydown',
        { selector: '.react-flow__node', text: `Measured concept ${run}` },
        () => page.keyboard.press('Enter'),
      ),
    );
  }
  report('Create a concept on a board (100 nodes)', times, 50);
});

test('opening a context menu', async ({ page }) => {
  await openBoard(page, 'interview-big-picture');
  const times: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const target = await centerOf(node(page, 'redis'));
    times.push(
      await timeToFrame(page, 'contextmenu', { selector: '[role=menu]' }, () =>
        page.mouse.click(target.x, target.y, { button: 'right' }),
      ),
    );
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  }
  report('Open the context menu of a node', times, 50);
});

test('opening a cached document', async ({ page }) => {
  await page.goto('/knowledge');
  await page.getByLabel('Filter concepts').fill('redis cluster');
  const link = page.getByRole('row', { name: /Redis Cluster/ }).getByRole('link');
  const times: number[] = [];
  for (let run = 0; run <= RUNS; run++) {
    const time = await timeToFrame(
      page,
      'click',
      { selector: '.bn-editor', text: 'No proxy is involved' },
      () => link.click(),
    );
    // The first run loads the document; only later ones use the cache.
    if (run > 0) times.push(time);
    await page.keyboard.press('Escape');
    await expect(page.locator('.bn-editor')).toHaveCount(0);
  }
  report('Open a cached document in the side panel', times, 100);
});

test('filtering a thousand questions', async ({ page }) => {
  await page.goto('/questions');
  const field = page.getByLabel('Filter questions');
  const grid = page.getByRole('grid', { name: 'Questions' });
  const all = await grid.getAttribute('aria-rowcount');
  expect(Number(all)).toBeGreaterThan(1000);
  const times: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    await field.focus();
    times.push(
      await timeToFrame(
        page,
        'input',
        { selector: `[role=grid][aria-rowcount]:not([aria-rowcount="${all}"])` },
        () => page.keyboard.type('r'),
      ),
    );
    await field.fill('');
    await expect(grid).toHaveAttribute('aria-rowcount', all!);
  }
  report('Filter 1,000 questions', times, 100);
});

test('returning to a board', async ({ page }) => {
  await openBoard(page, 'interview-big-picture');
  const times: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    await page.getByRole('link', { name: 'Boards', exact: true }).click();
    const link = page.getByRole('row', { name: /Interview Big Picture/ }).getByRole('link');
    await expect(link).toBeVisible();
    times.push(
      await timeToFrame(
        page,
        'click',
        { selector: '.react-flow__node[style*="visible"], .react-flow__node', count: 100 },
        () => link.click(),
      ),
    );
  }
  report('Restore a board with 100 nodes', times, 100);
});

test('moving the canvas with a hundred nodes', async ({ page }) => {
  await openBoard(page, 'interview-big-picture');
  const start = await emptySpot(page);
  await page.evaluate(() => {
    const frames: number[] = [];
    let previous = performance.now();
    const loop = (now: number) => {
      frames.push(now - previous);
      previous = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    (window as { frameTimes?: number[] }).frameTimes = frames;
  });
  const gesture = async (from: { x: number; y: number }) => {
    await page.evaluate(() => void ((window as { frameTimes?: number[] }).frameTimes!.length = 0));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let step = 1; step <= 90; step++) {
      await page.mouse.move(
        from.x + Math.sin(step / 8) * 160,
        from.y - Math.abs(Math.sin(step / 11)) * 200,
      );
    }
    await page.mouse.up();
    return page.evaluate(() => (window as unknown as { frameTimes: number[] }).frameTimes.slice(1));
  };
  for (const [name, frames] of [
    ['Pan the canvas (frame time)', await gesture(start)],
    ['Drag a node (frame time)', await gesture(await centerOf(node(page, 'redis')))],
  ] as const) {
    report(name, frames, 17.5);
    const slow = frames.filter((time) => time > 34).length;
    expect(slow / frames.length, `${name}: share of dropped frames`).toBeLessThan(0.05);
  }
});
