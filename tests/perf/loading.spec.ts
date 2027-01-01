import type { Page } from '@playwright/test';
import { expect, test, waitUntilSaved } from '../e2e/fixtures';
import { moveServerFarAway, report, timeToFrame } from './measure';

test.beforeEach(({ page }) => moveServerFarAway(page));

/** Milliseconds from opening an address until something is on the screen. */
async function timeToShow(page: Page, url: string, selector: string): Promise<number> {
  await page.addInitScript((shown) => {
    const check = () => {
      if (document.querySelector(shown)) Object.assign(window, { shownAt: performance.now() });
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  }, selector);
  await page.goto(url);
  const read = () => page.evaluate(() => (window as { shownAt?: number }).shownAt ?? 0);
  await expect.poll(read, { timeout: 30_000 }).toBeGreaterThan(0);
  return read();
}

test('starting', async ({ page }) => {
  const rows = '[role=row] a[href^="/tech/concepts/"]';
  report(
    'The first start in a browser',
    [await timeToShow(page, '/folders/fol_everything', rows)],
    4000,
  );
  await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['haostudy-copy']);
  const times: number[] = [];
  for (let run = 0; run < 7; run++)
    times.push(await timeToShow(page, '/folders/fol_everything', rows));
  report('Every other start', times, 1500);
});

test('opening documents that are not loaded yet', async ({ page }) => {
  await page.goto('/folders/fol_everything');
  const times: number[] = [];
  for (const title of [
    'Rate limiter',
    'Idempotency key',
    'Message queue',
    'Bloom filter',
    'Isolation levels',
  ]) {
    await page.getByLabel('Filter by name').fill(title);
    const link = page.getByRole('row', { name: title }).getByRole('link').first();
    await expect(link).toBeVisible();
    const shown = { selector: '.bn-editor p, .bn-editor h2' };
    times.push(await timeToFrame(page, 'click', shown, () => link.click()));
    await page.keyboard.press('Escape');
    await expect(page.locator('.bn-editor')).toHaveCount(0);
  }
  report('Open a document that is not loaded yet', times, 500);
});

test('the server is asked rarely while somebody works', async ({ page }) => {
  const saves: number[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') saves.push(request.postData()?.length ?? 0);
  });
  await page.goto('/concepts/cpt_rate-limiter');
  await page.locator('.bn-editor p').first().click();
  await page.keyboard.type('Somebody writes without a pause for some time. '.repeat(4), {
    delay: 80,
  });
  await waitUntilSaved(page);
  process.stdout.write(
    `Writing for 15 seconds: ${saves.length} requests, ${saves.join(' + ')} characters\n`,
  );
  expect(saves.length).toBeLessThanOrEqual(4);
});

test('memory', async ({ page, context }) => {
  const session = await context.newCDPSession(page);
  const heap = async () => {
    await session.send('HeapProfiler.collectGarbage');
    return (await session.send('Runtime.getHeapUsage')).usedSize / 1e6;
  };
  await page.goto('/folders/fol_everything');
  await expect(page.getByRole('row').nth(5)).toBeVisible();
  const atStart = await heap();
  const links = page.locator('[role=row] a[href^="/tech/concepts/"]');
  for (let index = 0; index < 15; index++) {
    await links.nth(index).click();
    await expect(page.locator('.bn-editor')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.bn-editor')).toHaveCount(0);
  }
  const later = await heap();
  process.stdout.write(
    `Memory: ${atStart.toFixed(0)} MB at the start, ${later.toFixed(0)} MB after 15 pages\n`,
  );
  expect(later).toBeLessThan(250);
});
