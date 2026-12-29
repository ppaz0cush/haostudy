import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { expect, test, waitUntilSaved } from './fixtures';
import { readStored } from './stored';

/**
 * What only a real browser does: tabs and browsers that end without a chance to say goodbye, no space left, and two
 * browsers that know nothing of each other. The random histories in `src/data/simulation` cover the combinations.
 */
const CONCEPT = 'cpt_redis-functions';
const editor = (page: Page) => page.locator('.bn-editor');

async function write(page: Page, text: string): Promise<void> {
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
}

/** Everything that the journal of any tab holds, see `src/data/persistence/journal.ts`. */
const secured = (page: Page) => page.evaluate(() => JSON.stringify(localStorage));

/** As if the server was gone. The page itself is still there. Call the result to have it back. */
async function disconnect(context: BrowserContext): Promise<() => void> {
  let isGone = true;
  await context.route('**/api/**', (route) => (isGone ? route.abort() : route.fallback()));
  return () => (isGone = false);
}

test.describe('a tab that ends', () => {
  test.use({ allowErrors: /net::ERR_FAILED/ });

  test('right after the last letter has saved that letter', async ({ page, context }) => {
    await page.goto(`/concepts/${CONCEPT}`);
    await write(page, 'The very last letter: Z');
    const closed = page.waitForEvent('close');
    await page.close({ runBeforeUnload: true });
    await closed;

    const next = await context.newPage();
    await next.goto(`/concepts/${CONCEPT}`);
    await expect(editor(next)).toContainText('The very last letter: Z');
  });

  test('with a crash while the server is gone has lost nothing', async ({ page, context }) => {
    await page.goto(`/concepts/${CONCEPT}`);
    await expect(editor(page)).toBeVisible();
    const connect = await disconnect(context);
    await write(page, 'Written before the crash.');
    await expect.poll(() => secured(page)).toContain('Written before the crash.');
    const crashed = page.waitForEvent('crash');
    await page.goto('chrome://crash').catch(() => {});
    await crashed;
    connect();

    const next = await context.newPage();
    await next.goto(`/concepts/${CONCEPT}`);
    await expect(editor(next).getByText('Written before the crash.')).toHaveCount(1);
    await waitUntilSaved(next);
    expect(await secured(next)).not.toContain('Written before the crash.');
  });

  test('asks before it loses something, because the browser has no space left', async ({
    page,
    context,
  }) => {
    await page.goto(`/concepts/${CONCEPT}`);
    await expect(editor(page)).toBeVisible();
    const connect = await disconnect(context);
    await page.evaluate(() => {
      for (let size = 2 ** 20, count = 0; size >= 1; count++) {
        try {
          localStorage.setItem(`filler ${count}`, 'x'.repeat(size));
        } catch {
          size /= 2;
        }
      }
    });
    await write(page, 'There is no space for this.');
    await expect(page.getByRole('alert')).toContainText('Leave this page open');
    await expect(page.getByRole('alert')).not.toContainText('Nothing is lost');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download backup' }).click();
    expect((await download).suggestedFilename()).toContain('unsaved-changes');
    const question = page.waitForEvent('dialog');
    void page.close({ runBeforeUnload: true });
    const dialog = await question;
    expect(dialog.type()).toBe('beforeunload');
    await dialog.dismiss();

    connect();
    await waitUntilSaved(page);
    await page.reload();
    await expect(editor(page)).toContainText('There is no space for this.');
  });
});

test('says so when a newer version has left something that this one cannot read', async ({
  page,
}) => {
  await page.goto('/boards');
  await expect(page.getByRole('button', { name: 'New board' })).toBeVisible();
  const newer = JSON.stringify({ version: 999, workspaceId: 'x', entries: [], lost: [] });
  await page.evaluate((text) => localStorage.setItem('haostudy:journal:newer', text), newer);
  await page.reload();
  const message = page.getByRole('dialog', {
    name: '1 unsaved change in this browser could not be read',
  });
  await expect(message).toContainText('Nothing was deleted');
  const download = page.waitForEvent('download');
  await message.getByRole('button', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toContain('unsaved-changes');
  expect(await page.evaluate(() => localStorage.getItem('haostudy:journal:newer'))).toBe(newer);
});

test('a browser that is killed while somebody types keeps what was saved, and goes on', async ({
  context,
  baseURL,
}) => {
  const profile = mkdtempSync(join(tmpdir(), 'haostudy-e2e-profile-'));
  const cookies = await context.cookies();
  const open = async () => {
    const browser = await chromium.launchPersistentContext(profile, { baseURL: baseURL! });
    await browser.addCookies(cookies);
    const page = browser.pages()[0]!;
    await page.goto(`/concepts/${CONCEPT}`);
    await expect(editor(page)).toBeVisible();
    return { browser, page };
  };
  try {
    const first = await open();
    await write(first.page, 'Saved long ago. ');
    await waitUntilSaved(first.page);
    const sentences = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, index) => `Sentence ${from + index}. `).join('');
    await first.page.keyboard.type(sentences(0, 40));
    const typing = first.page.keyboard.type(sentences(40, 400)).catch(() => {});
    const session = await first.browser.browser()!.newBrowserCDPSession();
    const { processInfo } = await session.send('SystemInfo.getProcessInfo');
    const ended = first.browser.waitForEvent('close');
    process.kill(processInfo.find(({ type }) => type === 'browser')!.id, 'SIGKILL');
    await ended;
    await typing;

    const { browser, page } = await open();
    const block = editor(page).locator('.bn-block-outer', { hasText: 'Saved long ago.' });
    // How much of the rest is there depends on the moment, but it is whole, in order and there once.
    await expect(block).toHaveCount(1);
    expect(`Saved long ago. ${sentences(0, 400)}`).toContain((await block.innerText()).trim());
    await write(page, 'Writing on.');
    await waitUntilSaved(page);
    await page.reload();
    await expect(editor(page)).toContainText('Writing on.');
    await browser.close();
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
});

test('two browsers that write at the same time end up with everything from both', async ({
  page,
  browser,
  context,
  server,
}) => {
  const elsewhere = await browser.newContext();
  await elsewhere.addCookies(await context.cookies());
  const other = await elsewhere.newPage();
  const pages = [page, other];
  for (const each of pages) {
    await each.goto(`${server.url}/concepts/${CONCEPT}`);
    await expect(editor(each)).toBeVisible();
  }
  await Promise.all([
    write(page, 'From the desk: servers restart, and the functions are still there.'),
    write(other, 'From the sofa: a function has a name and belongs to a library.'),
  ]);
  await page.getByRole('textbox', { name: 'Title' }).fill('Redis Functions and Libraries');
  await Promise.all(pages.map(waitUntilSaved));

  // Nobody has to do anything: a visible page asks for the changes of others.
  for (const each of pages) {
    await each.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(editor(each)).toContainText('servers restart, and the functions are still there.');
    await expect(editor(each)).toContainText('a function has a name and belongs to a library.');
    await expect(each.getByRole('textbox', { name: 'Title' })).toHaveValue(/and Libraries$/);
  }
  const { documentId } = await readStored(server, 'concepts', CONCEPT);
  const { blocks } = await readStored(server, 'documents', String(documentId));
  expect(String(blocks).match(/From the desk|From the sofa/g)).toHaveLength(2);
  await elsewhere.close();
});
