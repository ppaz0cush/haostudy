import type { Page } from '@playwright/test';
import { drag, centerOf, expect, node, openBoard, test, waitUntilSaved } from '../e2e/fixtures';
import { report, timeToFrame } from './measure';

/** From Vietnam, a request to Cloudflare and its database takes about this long. */
const LATENCY = 150;

test.beforeEach(async ({ page, context }) => {
  const session = await context.newCDPSession(page);
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: LATENCY,
    downloadThroughput: 50e6 / 8,
    uploadThroughput: 20e6 / 8,
  });
});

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
  const rows = '[role=row] a[href^="/concepts/"]';
  report('The first start in a browser', [await timeToShow(page, '/knowledge', rows)], 4000);
  await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['haostudy-copy']);
  const times: number[] = [];
  for (let run = 0; run < 7; run++) times.push(await timeToShow(page, '/knowledge', rows));
  report('Every other start', times, 1500);
});

test('opening documents that are not loaded yet', async ({ page }) => {
  await page.goto('/knowledge');
  const times: number[] = [];
  for (const title of [
    'Redis Cluster',
    'Rate Limiting',
    'Consumer Groups',
    'Virtual Threads',
    'Bloom Filter',
  ]) {
    await page.getByLabel('Filter concepts').fill(title);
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
  await page.goto('/concepts/cpt_rate-limiting');
  await page.locator('.bn-editor p').first().click();
  await page.keyboard.type('Somebody writes without a pause for some time. '.repeat(4), {
    delay: 80,
  });
  await waitUntilSaved(page);
  process.stdout.write(
    `Writing for 15 seconds: ${saves.length} requests, ${saves.join(' + ')} characters\n`,
  );
  expect(saves.length).toBeLessThanOrEqual(4);

  saves.length = 0;
  await openBoard(page, 'redis-overview');
  for (let step = 0; step < 5; step++) {
    const from = await centerOf(node(page, 'redis'));
    await drag(page, from, { x: from.x + 30, y: from.y + 10 });
  }
  await waitUntilSaved(page);
  process.stdout.write(
    `Dragging a node five times: ${saves.length} requests, ${saves.join(' + ')} characters\n`,
  );
  expect(saves.length).toBeLessThanOrEqual(3);
});

test('memory', async ({ page, context }) => {
  const session = await context.newCDPSession(page);
  const heap = async () => {
    await session.send('HeapProfiler.collectGarbage');
    return (await session.send('Runtime.getHeapUsage')).usedSize / 1e6;
  };
  await page.goto('/knowledge');
  await expect(page.getByRole('row').nth(5)).toBeVisible();
  const atStart = await heap();
  const links = page.locator('[role=row] a[href^="/concepts/"]');
  for (let index = 0; index < 15; index++) {
    await links.nth(index).click();
    await expect(page.locator('.bn-editor')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.bn-editor')).toHaveCount(0);
  }
  for (const board of ['redis-overview', 'kafka-fundamentals', 'interview-big-picture']) {
    await page.getByRole('link', { name: 'Boards', exact: true }).click();
    await page.locator(`[role=row] a[href$="/boards/brd_${board}"]`).click();
    await expect(page.locator('.react-flow__node').first()).toBeVisible();
  }
  await page.getByRole('link', { name: 'Knowledge', exact: true }).click();
  await expect(page.getByRole('row').nth(5)).toBeVisible();
  const later = await heap();
  process.stdout.write(
    `Memory: ${atStart.toFixed(0)} MB at the start, ${later.toFixed(0)} MB after 15 documents and 3 boards\n`,
  );
  expect(later).toBeLessThan(250);
});
