import type { BrowserContext, Page } from '@playwright/test';
import { expect, panel, test, visit, waitUntilSaved } from './fixtures';
import { readStored, saveElsewhere } from './stored';

/** What he learns from day to day: every result and every word of "Missed" counts, also without a server and after a reload. */
const SHARDING = { id: 'cpt_db-sharding', name: 'Sharding' };
const SHARD_KEY = { id: 'cpt_q-shard-key', name: 'How do you choose a shard key?' };
const asked = (page: Page) => page.getByRole('main').getByRole('heading', { level: 2 }).first();
const position = (page: Page) => page.getByRole('main').getByText(/^\d of \d$/);
const missed = (page: Page) => page.getByRole('textbox', { name: 'Missed' });
const ratings = (page: Page) => page.getByRole('group', { name: 'How well did you know it?' });

/** As if the server was gone. The page itself is still there. Call the result to have it back. */
async function disconnect(context: BrowserContext): Promise<() => void> {
  let isGone = true;
  await context.route('**/api/**', (route) => (isGone ? route.abort() : route.fallback()));
  return () => (isGone = false);
}

/** Begins with the two concepts that have "shard" in their name, and says which one is asked first. */
async function practiceShards(page: Page) {
  await visit(page, '/folders/fol_everything');
  await page.getByLabel('Filter by name').fill('shard');
  await page.getByRole('button', { name: 'Practice 2' }).click();
  await expect(position(page)).toHaveText('1 of 2');
  const isFirst = (await asked(page).innerText()) === SHARDING.name;
  return isFirst ? [SHARDING, SHARD_KEY] : [SHARD_KEY, SHARDING];
}

test.describe('without a server', () => {
  test.use({ allowErrors: /net::ERR_FAILED/ });

  test('practice goes on, and is all there after a reload, also what is corrected by going back', async ({
    page,
    context,
    server,
  }) => {
    const [first, second] = await practiceShards(page);
    const before = await readStored(server, 'concepts', first!.id);
    const connect = await disconnect(context);
    await expect(ratings(page)).toHaveCount(0);
    await page.keyboard.press('Space');
    await missed(page).click();
    await page.keyboard.type('Quên khoá nóng 🧠 1 2 3');
    await page.keyboard.press('Escape');
    await page.keyboard.press('1');
    await expect(asked(page)).toHaveText(second!.name);
    await page.reload();
    await expect(page.getByText('The server is not reachable')).toBeVisible();
    await saveElsewhere(server, 'concepts', first!.id, (concept) => ({
      ...concept,
      status: 'solid',
    }));
    connect();
    await page.getByRole('button', { name: 'Try again' }).click();

    await expect(position(page)).toHaveText('2 of 2');
    await expect(asked(page)).toHaveText(second!.name);
    await expect(ratings(page)).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(missed(page)).toHaveValue('Quên khoá nóng 🧠 1 2 3');
    await expect(ratings(page).getByRole('button', { name: /^No/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.press('2');
    await page.keyboard.press('Space');
    await page.keyboard.press('3');
    await expect(page.getByRole('heading', { name: 'Done: 2 practiced' })).toBeVisible();

    await waitUntilSaved(page);
    expect(await readStored(server, 'concepts', first!.id)).toMatchObject({
      lastResult: 'partly',
      practiceCount: Number(before['practiceCount']) + 1,
      missed: 'Quên khoá nóng 🧠 1 2 3',
      status: 'solid',
    });
    expect(await readStored(server, 'concepts', second!.id)).toMatchObject({ lastResult: 'good' });
    await page.getByRole('button', { name: 'Repeat the one that was not good' }).click();
    await expect(asked(page)).toHaveText(first!.name);
  });
});

test('numbers that he writes on the page beside it are words, and no rating', async ({
  page,
  server,
}) => {
  const [first] = await practiceShards(page);
  const { practiceCount } = await readStored(server, 'concepts', first!.id);
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Open its page beside, to change it' }).click();
  await panel(page).locator('.bn-editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('1 2 3 bước');
  await expect(page.getByRole('main')).toContainText('1 2 3 bước');
  await waitUntilSaved(page);
  await expect(position(page)).toHaveText('1 of 2');
  expect(await readStored(server, 'concepts', first!.id)).toMatchObject({ practiceCount });
});
