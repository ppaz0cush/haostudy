import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import type { Download, Page } from '@playwright/test';
import { expect, node, openBoard, reload, test, waitUntilSaved } from './fixtures';
import { changeRows, loadAgain, readStored, saveElsewhere } from './stored';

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

/** The records in a downloaded backup, which are the first file of the archive. */
async function contentOf(backup: Download) {
  expect(backup.suggestedFilename()).toMatch(/^haostudy-.*\.zip$/);
  const archive = await readFile(await backup.path());
  const start = 30 + archive.readUInt16LE(26);
  const packed = archive.subarray(start, start + archive.readUInt32LE(18));
  return JSON.parse(inflateRawSync(packed).toString('utf8'));
}

async function download(page: Page, button: string): Promise<Download> {
  const started = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).click();
  return started;
}

/** Everything is stored, read back and loaded again, which takes a while on a busy machine. */
const REPLACING = { timeout: 30_000 };

async function startEmpty(page: Page): Promise<void> {
  await page.goto('/settings/data');
  await page.getByRole('button', { name: 'Start empty…' }).click();
  await page.getByRole('button', { name: 'Start empty', exact: true }).click();
  await expect(page.getByText('0 concepts, 0 connections')).toBeVisible(REPLACING);
}

test.describe('saving', () => {
  test('what was typed right before closing the page is not lost', async ({ page }) => {
    await appendToDocument(page, 'rate-limiting', 'Typed in the last moment.');
    await page.reload();
    await expect(editor(page)).toContainText('Typed in the last moment.');
  });

  test('what is typed without any pause is secured in between, and stored at once with Ctrl+S', async ({
    page,
    server,
  }) => {
    await page.goto('/knowledge?peek=concept:cpt_rate-limiting');
    await editor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('W');
    await expect(page.locator('[data-phase]')).not.toHaveAttribute('data-phase', 'saved');
    const typing = page.keyboard.type('riting without a pause. '.repeat(8), { delay: 40 });
    // A crash would lose the rest.
    const secured = () => page.evaluate(() => JSON.stringify(localStorage));
    await expect.poll(secured).toContain('Writing without');
    await typing;
    await page.keyboard.type('The end.');
    await waitUntilSaved(page);
    const { plainText } = await readStored(server, 'documents', 'doc_rate-limiting');
    expect(plainText).toContain('The end.');
  });

  test('a title or description that is being typed is stored with Ctrl+S, and typing goes on', async ({
    page,
    server,
  }) => {
    await page.goto('/knowledge?peek=concept:cpt_rate-limiting');
    const description = page.getByRole('complementary').last().getByLabel('Description');
    await description.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Protects');
    await expect(page.locator('[data-phase]')).not.toHaveAttribute('data-phase', 'saved');
    await waitUntilSaved(page);
    const stored = async () =>
      (await readStored(server, 'concepts', 'cpt_rate-limiting')).description;
    expect(await stored()).toMatch(/ Protects$/);
    await page.keyboard.type(' the server.');
    await waitUntilSaved(page);
    expect(await stored()).toMatch(/ Protects the server\.$/);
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
      Object.keys(localStorage).filter((key) => key.startsWith('haostudy:journal:')),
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
    // Without a reload, which would load the document anyway.
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('link', { name: 'Developer' }).click();
    await page.getByRole('switch', { name: 'Loading fails' }).click();
    await page.goBack();
    await page.goBack();
    await expect(page.getByText('The document could not be loaded')).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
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

test.describe('the copy in this browser', () => {
  const copies = (page: Page) => page.evaluate(() => caches.keys());

  test('makes the next start ask only for what has changed', async ({ page, server }) => {
    await page.goto('/knowledge');
    await expect.poll(() => copies(page)).toEqual(['haostudy-copy']);
    await saveElsewhere(server, 'concepts', 'cpt_redis', (concept) => ({
      ...concept,
      title: 'Redis, renamed elsewhere',
    }));
    const loaded: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      // An open tab connects for AIs on the own computer. That loads nothing.
      if (pathname.startsWith('/api/') && !pathname.endsWith('/open-tab')) {
        loaded.push(pathname.split('/').at(-1)!);
      }
    });
    await page.goto('/concepts/cpt_redis');
    await expect(page.getByText('Redis, renamed elsewhere').first()).toBeVisible();
    await expect
      .poll(() => new Set(loaded))
      .toEqual(new Set(['workspace', 'changes', 'settings', 'doc_redis', 'mentions']));
  });

  test.describe('after the session has ended', () => {
    test.use({ allowErrors: /status of 401/ });

    test('is deleted', async ({ page, server }) => {
      await server.setPassword('correct horse battery');
      await page.goto('/knowledge');
      await expect.poll(() => copies(page)).toEqual(['haostudy-copy']);
      await server.db.prepare('DELETE FROM sessions').run();
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Sign in to HaoStudy' })).toBeVisible();
      await expect.poll(() => copies(page)).toEqual([]);
    });
  });
});

test.describe('backup', () => {
  test('a backup restores everything, and replaced data can be brought back', async ({ page }) => {
    await appendToDocument(page, 'rate-limiting', 'Part of the backup.');
    await waitUntilSaved(page);
    await page.goto('/settings/data');
    const backup = await download(page, 'Download');
    const content = await contentOf(backup);
    expect(content.collections.concepts.length).toBeGreaterThan(500);
    expect(JSON.stringify(content.documents)).toContain('Part of the backup.');
    await expect(page.getByText(/^The last backup is from/)).toBeVisible();

    await startEmpty(page);
    await page.goto('/knowledge');
    await expect(page.getByText('No concepts yet')).toBeVisible();

    await page.goto('/settings/data');
    await page.getByLabel('Backup file').setInputFiles(await backup.path());
    await page.getByRole('button', { name: 'Restore backup' }).click();
    await expect(page.getByText(/^539 concepts, 2/)).toBeVisible(REPLACING);
    await page.goto('/concepts/cpt_rate-limiting');
    await expect(page.locator('.bn-editor')).toContainText('Part of the backup.');

    // Going back leads to the empty workspace from before the restore.
    await page.goto('/settings/data');
    await page.getByRole('button', { name: 'Bring back…' }).first().click();
    await page.getByRole('button', { name: 'Bring back', exact: true }).click();
    await expect(page.getByText('0 concepts, 0 connections')).toBeVisible(REPLACING);
  });

  test('a backup of the first version can still be restored', async ({ page }) => {
    await page.goto('/settings/data');
    await page.getByLabel('Backup file').setInputFiles('src/data/earlier-versions/version-1.json');
    await page.getByRole('button', { name: 'Restore backup' }).click();
    await expect(page.getByText('3 concepts, 2 connections, 2 questions, 1 board')).toBeVisible(
      REPLACING,
    );
    await page.goto('/knowledge');
    await page.getByRole('link', { name: 'Redis', exact: true }).click();
    await expect(editor(page)).toContainText('Redis in one page');
    const image = editor(page).getByRole('img').first();
    await expect(image).toHaveJSProperty('complete', true);
    await expect(image).not.toHaveJSProperty('naturalWidth', 0);
  });

  test('choosing the wrong file first does not cost the original data', async ({ page }) => {
    await page.goto('/knowledge');
    await page.getByRole('button', { name: 'New concept' }).click();
    await page.keyboard.type('My own years of notes');
    await page.keyboard.press('Enter');
    await waitUntilSaved(page);
    await startEmpty(page);
    await startEmpty(page);

    const earlier = page.getByRole('region', { name: 'Earlier data' });
    const bringBack = earlier.getByRole('button', { name: 'Bring back…' });
    await expect(bringBack).toHaveCount(2);
    // The earlier data can also be saved as a file, and deleted when it is not needed any more.
    await earlier
      .getByRole('button', { name: /^Actions/ })
      .last()
      .click();
    const started = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'Download as backup' }).click();
    const { collections } = await contentOf(await started);
    expect(JSON.stringify(collections.concepts)).toContain('My own years of notes');
    await earlier
      .getByRole('button', { name: /^Actions/ })
      .first()
      .click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await page.getByRole('button', { name: 'Delete it' }).click();
    await expect(bringBack).toHaveCount(1);

    await bringBack.click();
    await page.getByRole('button', { name: 'Bring back', exact: true }).click();
    await expect(page.getByText(/^540 concepts, 2/)).toBeVisible(REPLACING);
    await page.goto('/knowledge');
    await page.getByLabel('Filter concepts').fill('my own years');
    await expect(page.getByRole('row', { name: /My own years of notes/ })).toBeVisible();
  });

  test('a backup that fails or cannot be restored is reported', async ({ page, server }) => {
    await page.goto('/settings/data');
    await page.evaluate(() => {
      const { stringify } = JSON;
      JSON.stringify = (value: unknown, ...rest: never[]) => {
        if ((value as { app?: string } | null)?.app === 'haostudy')
          throw new RangeError('Too long');
        return stringify(value, ...rest);
      };
    });
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await expect(page.getByText('The backup could not be created')).toBeVisible();
    await expect(page.getByText('There is no backup yet.')).toBeVisible();

    // As after going back to an older version, which does not know a new status of questions.
    await changeRows(server, "UPDATE questions SET status = 'forgotten'");
    await loadAgain(server);
    await page.reload();
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await expect(page.getByText('This backup could not be restored')).toBeVisible();
    await expect(page.getByText(/questions #\d+/)).toBeVisible();
    await contentOf(await download(page, 'Download anyway'));
    await expect(page.getByText('There is no backup yet.')).toBeVisible();
  });

  test('work that is in no backup for a week is mentioned until there is one', async ({ page }) => {
    await page.clock.install({ time: new Date('2027-01-01T08:00:00.000Z') });
    await page.goto('/knowledge');
    await page.getByRole('button', { name: 'New concept' }).click();
    await page.keyboard.type('Something new');
    await page.keyboard.press('Enter');
    await page.clock.runFor(2000);
    await waitUntilSaved(page);
    const reminder = page.getByRole('link', { name: 'No backup yet' });
    await expect(reminder).toHaveCount(0);

    await page.clock.setSystemTime(new Date('2027-01-09T08:00:00.000Z'));
    await page.reload();
    await expect(reminder).toBeVisible();
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await reminder.click();
    await expect(page).toHaveURL(/settings\/data/);
    await contentOf(await download(page, 'Download'));
    await expect(reminder).toHaveCount(0);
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

test.describe('a page that breaks', () => {
  test.use({ allowErrors: /Invalid time value/ });

  test('still lets the user download everything', async ({ page, server }) => {
    // The server would never store such a date.
    await changeRows(server, "UPDATE boards SET updated_at = 'yesterday'");
    await page.goto('/boards');
    await expect(page.getByText('This page ran into a problem')).toBeVisible();
    const content = await contentOf(await download(page, 'Download my data'));
    expect(content.collections.concepts).toHaveLength(539);
    expect(content.collections.boards[0].updatedAt).toBe('yesterday');
    await expect(page.getByRole('status').filter({ hasText: 'Downloaded' })).toBeVisible();
  });
});
