import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, node, openBoard, reload, test, waitUntilSaved } from './fixtures';

const panel = (page: Page) => page.getByRole('complementary', { name: 'Concept' });
const editor = (page: Page) => panel(page).locator('.bn-editor');

async function simulate(page: Page, name: 'Saving fails' | 'Loading fails'): Promise<void> {
  await page.goto('/settings/developer');
  await page.getByRole('switch', { name }).click();
}

/** Writes into the document of a concept and returns immediately. */
async function appendToDocument(page: Page, conceptKey: string, text: string): Promise<void> {
  await page.goto(`/knowledge?peek=concept:cpt_${conceptKey}`);
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
}

test.describe('saving', () => {
  test('what was typed right before closing the page is not lost', async ({ page }) => {
    await appendToDocument(page, 'rate-limiting', 'Typed in the last moment.');
    await page.reload();
    await expect(editor(page)).toContainText('Typed in the last moment.');
  });

  test('failed saves are reported, survive a reload and are saved later', async ({ page }) => {
    await simulate(page, 'Saving fails');
    await page.goto('/knowledge');
    await page.getByRole('button', { name: 'New concept' }).click();
    await page.keyboard.type('Unsaved Idea');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('could not be saved');
    await editor(page).click();
    await page.keyboard.type('Written while the storage was broken.');

    await page.reload();
    await expect(panel(page).getByLabel('Title')).toHaveValue('Unsaved Idea');
    await expect(editor(page)).toContainText('Written while the storage was broken.');
    await expect(page.getByRole('alert')).toContainText('could not be saved');

    await simulate(page, 'Saving fails');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await waitUntilSaved(page);
    // Nothing is left to recover: now it really comes from the database.
    const journals = await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.includes('unsaved')),
    );
    expect(journals).toEqual([]);
    await page.goto('/knowledge');
    await page.getByLabel('Filter concepts').fill('unsaved idea');
    await expect(page.getByRole('row', { name: /Unsaved Idea/ })).toBeVisible();
  });

  test('a document that cannot be loaded offers another attempt', async ({ page }) => {
    await simulate(page, 'Loading fails');
    await page.goto('/concepts/cpt_rate-limiting');
    await expect(page.getByText('The document could not be loaded')).toBeVisible();
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('haostudy:simulation')!);
      state.state.failReads = false;
      localStorage.setItem('haostudy:simulation', JSON.stringify(state));
    });
    await page.reload();
    await expect(page.locator('.bn-editor')).toContainText('A limit is a policy');
  });

  test('two tabs show the same data and do not overwrite each other', async ({ page, context }) => {
    await openBoard(page, 'redis-overview');
    const other = await context.newPage();
    await other.goto('/knowledge?peek=concept:cpt_redis-pubsub');
    await panel(other).getByLabel('Title').fill('Pub/Sub (renamed)');
    await panel(other).getByLabel('Title').press('Enter');
    await expect(node(page, 'redis-pubsub')).toContainText('Pub/Sub (renamed)');

    // The first tab changes another property of the same concept.
    await page.goto('/knowledge?peek=concept:cpt_redis-pubsub');
    await panel(page).getByRole('button', { name: 'Priority' }).click();
    await page.getByRole('menuitem', { name: 'Low' }).click();
    await expect(panel(other).getByRole('button', { name: 'Priority' })).toContainText('low');
    await reload(other);
    await expect(panel(other).getByLabel('Title')).toHaveValue('Pub/Sub (renamed)');
    await expect(panel(other).getByRole('button', { name: 'Priority' })).toContainText('low');
  });

  test('cleaning up waits until no other tab is open', async ({ page, context }) => {
    await page.goto('/settings/data');
    const other = await context.newPage();
    await other.goto('/knowledge');
    await expect(other.getByRole('grid').or(other.getByRole('table')).first()).toBeVisible();
    await page.getByRole('button', { name: 'Clean up…' }).click();
    await expect(page.getByText('Close all other HaoStudy tabs')).toBeVisible();
    await other.close();
    await page.getByRole('button', { name: 'Clean up…' }).click();
    await expect(page.getByText('There is nothing to clean up')).toBeVisible();
  });

  test('two tabs can write into the same document', async ({ page, context }) => {
    const address = '/knowledge?peek=concept:cpt_rate-limiting';
    await page.goto(address);
    const other = await context.newPage();
    await other.goto(address);
    await expect(editor(other)).toContainText('A limit is a policy');

    // One adds to the end, the other one to the first paragraph, without waiting for each other.
    await editor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await editor(other).getByText('A limit is a policy').click();
    await other.keyboard.press('End');
    await Promise.all([
      page.keyboard.type('Written in the first tab.', { delay: 60 }),
      other.keyboard.type(' Written in the second tab.', { delay: 60 }),
    ]);
    for (const tab of [page, other]) {
      await expect(editor(tab)).toContainText('Written in the first tab.');
      await expect(editor(tab)).toContainText('Written in the second tab.');
      await waitUntilSaved(tab);
    }
    await page.waitForTimeout(1000);
    await reload(page);
    await expect(editor(page)).toContainText('Written in the first tab.');
    await expect(editor(page)).toContainText('Written in the second tab.');
    // Nothing was mistaken for a conflict, which would show both versions of a paragraph.
    await expect(editor(page).getByText('A limit is a policy')).toHaveCount(1);
  });

  test('a document started in another tab appears instead of an empty editor', async ({
    page,
    context,
  }) => {
    const address = '/knowledge?peek=concept:cpt_redis-functions';
    await page.goto(address);
    await expect(editor(page)).toBeVisible();
    const other = await context.newPage();
    await other.goto(address);
    await editor(other).click();
    await other.keyboard.type('Started elsewhere.');
    await expect(editor(page)).toContainText('Started elsewhere.');
    await editor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Continued here.');
    await expect(editor(other)).toContainText('Started elsewhere. Continued here.');
  });
});

test.describe('backup', () => {
  test('a backup restores everything, and replaced data can be brought back', async ({ page }) => {
    await appendToDocument(page, 'rate-limiting', 'Part of the backup.');
    await waitUntilSaved(page);
    await page.goto('/settings/data');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    const path = await (await download).path();
    expect(JSON.parse(await readFile(path, 'utf8')).collections.concepts.length).toBeGreaterThan(
      500,
    );

    await page.getByRole('button', { name: 'Start empty…' }).click();
    await page.getByRole('button', { name: 'Start empty', exact: true }).click();
    await expect(page.getByText('0 concepts, 0 connections')).toBeVisible();
    await page.goto('/knowledge');
    await expect(page.getByText('No concepts yet')).toBeVisible();

    await page.goto('/settings/data');
    await page.getByLabel('Backup file').setInputFiles(path);
    await page.getByRole('button', { name: 'Restore backup' }).click();
    await expect(page.getByText(/^539 concepts/)).toBeVisible();
    await page.goto('/concepts/cpt_rate-limiting');
    await expect(page.locator('.bn-editor')).toContainText('Part of the backup.');

    // Going back leads to the empty workspace from before the restore.
    await page.goto('/settings/data');
    await page.getByRole('button', { name: 'Bring back…' }).click();
    await page.getByRole('button', { name: 'Bring back', exact: true }).click();
    await expect(page.getByText('0 concepts, 0 connections')).toBeVisible();
  });

  test('a file that is not a backup is refused', async ({ page }) => {
    await page.goto('/settings/data');
    await page.getByLabel('Backup file').setInputFiles({
      name: 'notes.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"hello": "world"}'),
    });
    await expect(page.getByText('This file is not a HaoStudy backup.')).toBeVisible();
  });
});
