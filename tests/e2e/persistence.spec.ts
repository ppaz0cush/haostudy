import type { Download, Page } from '@playwright/test';
import { contentOf, download, REPLACING } from './backups';
import { expect, newConcept, panel, reload, test, waitUntilSaved } from './fixtures';
import { changeRows, loadAgain, readStored, saveElsewhere } from './stored';

const editor = (page: Page) => panel(page).locator('.bn-editor');

/** As if the server was ill. Call the result when it is well again. */
async function fail(page: Page, method: 'GET' | 'POST', address: string): Promise<() => void> {
  let isIll = true;
  await page.route(address, (route) =>
    isIll && route.request().method() === method ? route.abort() : route.fallback(),
  );
  return () => (isIll = false);
}

/** Writes into the document of a concept and returns immediately. */
async function appendToDocument(page: Page, conceptKey: string, text: string): Promise<void> {
  await page.goto(`/folders/fol_everything?peek=concept:cpt_${conceptKey}`);
  await editor(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
}

async function restore(page: Page, backup: Download): Promise<void> {
  await page.goto('/settings/data');
  await page.getByLabel('Backup file').setInputFiles(await backup.path());
  await page.getByRole('button', { name: 'Restore backup' }).click();
}
const counts = (page: Page, concepts: number) =>
  expect(page.getByText(`${concepts} concepts, 80 lines`)).toBeVisible(REPLACING);

test.describe('saving', () => {
  test('what was typed right before closing the page is not lost', async ({ page }) => {
    await appendToDocument(page, 'rate-limiter', 'Typed in the last moment.');
    await page.reload();
    await expect(editor(page)).toContainText('Typed in the last moment.');
  });

  test('what is typed without any pause is secured in between, and stored at once with Ctrl+S', async ({
    page,
    server,
  }) => {
    await page.goto('/folders/fol_everything?peek=concept:cpt_rate-limiter');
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
    const { plainText } = await readStored(server, 'documents', 'doc_cpt_rate-limiter');
    expect(plainText).toContain('The end.');
  });

  test('a name that is being typed is stored with Ctrl+S, and typing goes on', async ({
    page,
    server,
  }) => {
    await page.goto('/folders/fol_everything?peek=concept:cpt_rate-limiter');
    await panel(page).getByLabel('Name').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' protects');
    await expect(page.locator('[data-phase]')).not.toHaveAttribute('data-phase', 'saved');
    await waitUntilSaved(page);
    const stored = async () => (await readStored(server, 'concepts', 'cpt_rate-limiter')).title;
    expect(await stored()).toMatch(/ protects$/);
    await page.keyboard.type(' the server.');
    await waitUntilSaved(page);
    expect(await stored()).toMatch(/ protects the server\.$/);
  });

  test.describe('with a server that is ill', () => {
    test.use({ allowErrors: /net::ERR_FAILED/ });

    test('failed saves are reported, survive a reload and are saved later', async ({ page }) => {
      const recover = await fail(page, 'POST', '**/changes');
      await page.goto('/folders/fol_everything');
      await newConcept(page, 'Unsaved Idea');
      await expect(page.getByRole('alert')).toContainText('could not be saved');
      await editor(page).click();
      await page.keyboard.type('Written while the storage was broken.');

      await page.reload();
      await expect(panel(page).getByLabel('Name')).toHaveText('Unsaved Idea');
      await expect(editor(page)).toContainText('Written while the storage was broken.');
      await expect(page.getByRole('alert')).toContainText('could not be saved');

      recover();
      await waitUntilSaved(page);
      await expect(page.getByRole('alert')).toHaveCount(0);
      // Nothing is left to recover: now it really comes from the database.
      const journals = await page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith('haostudy:changes:')),
      );
      expect(journals).toEqual([]);
      await page.goto('/folders/fol_everything');
      await page.getByLabel('Filter by name').fill('unsaved idea');
      await expect(page.getByRole('row', { name: /Unsaved Idea/ })).toBeVisible();
    });

    test('a page that cannot be loaded offers another attempt', async ({ page }) => {
      const recover = await fail(page, 'GET', '**/records/documents/**');
      await page.goto('/concepts/cpt_rate-limiter');
      await expect(page.getByText('could not be loaded')).toBeVisible();
      recover();
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.locator('.bn-editor')).toContainText('Allows each user');
    });
  });

  test('two tabs show the same data and do not overwrite each other', async ({ page, context }) => {
    const address = '/folders/fol_everything?peek=concept:cpt_message-queue';
    await page.goto('/folders/fol_everything');
    const other = await context.newPage();
    await other.goto(address);
    await panel(other).getByLabel('Name').fill('Queue (renamed)');
    await panel(other).getByLabel('Name').press('Enter');
    await page.getByLabel('Filter by name').fill('queue');
    await expect(page.getByRole('row', { name: /Queue \(renamed\)/ })).toBeVisible();

    // The first tab changes another property of the same concept.
    await page.goto(address);
    await panel(page).getByRole('button', { name: 'Priority' }).click();
    await page.getByRole('menuitem', { name: 'Low' }).click();
    await expect(panel(other).getByRole('button', { name: 'Priority' })).toContainText('low');
    await reload(other);
    await expect(panel(other).getByLabel('Name')).toHaveText('Queue (renamed)');
    await expect(panel(other).getByRole('button', { name: 'Priority' })).toContainText('low');
  });

  test('two tabs can write into the same document', async ({ page, context }) => {
    const address = '/folders/fol_everything?peek=concept:cpt_rate-limiter';
    await page.goto(address);
    const other = await context.newPage();
    await other.goto(address);
    await expect(editor(other)).toContainText('Allows each user');

    // One adds to the end, the other one to the first paragraph, without waiting for each other.
    await editor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await editor(other).getByText('Allows each user').click();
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
    await expect(editor(page).getByText('Allows each user')).toHaveCount(1);
  });

  test('a document started in another tab appears instead of an empty editor', async ({
    page,
    context,
    server,
  }) => {
    const { id } = await server.request<{ id: string }>('POST', '/concepts', { title: 'No page' });
    const address = `/folders/fol_everything?peek=concept:${id}`;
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
    await page.goto('/folders/fol_everything');
    await expect.poll(() => copies(page)).toEqual(['haostudy-copy']);
    await saveElsewhere(server, 'concepts', 'cpt_cache', (concept) => ({
      ...concept,
      title: 'Cache, renamed elsewhere',
    }));
    const loaded: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith('/api/')) loaded.push(pathname.split('/').at(-1)!);
    });
    await page.goto('/concepts/cpt_cache');
    await expect(page.getByText('Cache, renamed elsewhere').first()).toBeVisible();
    await expect
      .poll(() => new Set(loaded))
      .toEqual(new Set(['workspace', 'changes', 'settings', 'sharing', 'doc_cpt_cache', 'uses']));
  });

  test.describe('after the session has ended', () => {
    test.use({ allowErrors: /status of 401/ });

    test('is deleted', async ({ page, server }) => {
      await server.setPassword('correct horse battery');
      await page.goto('/folders/fol_everything');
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
    await appendToDocument(page, 'rate-limiter', 'Part of the backup.');
    await waitUntilSaved(page);
    await page.goto('/settings/data');
    const backup = await download(page, 'Download');
    const content = await contentOf(backup);
    expect(content.collections.concepts).toHaveLength(72);
    expect(JSON.stringify(content.documents)).toContain('Part of the backup.');
    await expect(page.getByText(/^The last backup is from/)).toBeVisible();

    await appendToDocument(page, 'rate-limiter', 'Written after the backup.');
    await newConcept(page, 'Only after the backup');
    await waitUntilSaved(page);

    await restore(page, backup);
    await counts(page, 72);
    await page.goto('/concepts/cpt_rate-limiter');
    await expect(page.locator('.bn-editor')).toContainText('Part of the backup.');
    await expect(page.locator('.bn-editor')).not.toContainText('Written after the backup.');

    await page.goto('/settings/data');
    await page.getByRole('button', { name: 'Bring back…' }).first().click();
    await page.getByRole('button', { name: 'Bring back', exact: true }).click();
    await counts(page, 73);
    await page.goto('/concepts/cpt_rate-limiter');
    await expect(page.locator('.bn-editor')).toContainText('Written after the backup.');
  });

  test('choosing the wrong file first does not cost the original data', async ({ page }) => {
    await page.goto('/settings/data');
    const wrong = await download(page, 'Download');
    await page.goto('/folders/fol_everything');
    await newConcept(page, 'My own years of notes');
    await waitUntilSaved(page);
    await restore(page, wrong);
    await counts(page, 72);
    await restore(page, wrong);
    const earlier = page.getByRole('region', { name: 'Earlier data' });
    const bringBack = earlier.getByRole('button', { name: 'Bring back…' });
    await expect(bringBack).toHaveCount(2, REPLACING);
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
    await counts(page, 73);
    await page.goto('/folders/fol_everything');
    await page.getByLabel('Filter by name').fill('my own years');
    await expect(page.getByRole('row', { name: /My own years of notes/ })).toBeVisible();
  });

  test('a backup that fails or cannot be restored is reported', async ({ page, server }) => {
    await page.goto('/settings/data');
    await page.evaluate(() => {
      const { stringify } = JSON;
      JSON.stringify = (value: unknown, ...rest: never[]) => {
        if ((value as { app?: string } | null)?.app) throw new RangeError('Too long');
        return stringify(value, ...rest);
      };
    });
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await expect(page.getByText('The backup could not be created')).toBeVisible();
    await expect(page.getByText('There is no backup yet.')).toBeVisible();

    // As after going back to an older version, which does not know a new status of concepts.
    await changeRows(server, "UPDATE concepts SET status = 'forgotten'");
    await loadAgain(server);
    await page.reload();
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await expect(page.getByText('This backup could not be restored')).toBeVisible();
    await expect(page.getByText(/concepts #\d+/)).toBeVisible();
    await contentOf(await download(page, 'Download anyway'));
    await expect(page.getByText('There is no backup yet.')).toBeVisible();
  });

  test('work that is in no backup for a week is mentioned until there is one', async ({ page }) => {
    await page.clock.install({ time: new Date('2027-01-01T08:00:00.000Z') });
    await page.goto('/folders/fol_everything');
    await newConcept(page, 'Something new');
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
    await changeRows(server, "UPDATE concepts SET updated_at = 'yesterday'");
    await page.goto('/folders/fol_everything');
    await expect(page.getByText('This page ran into a problem')).toBeVisible();
    const content = await contentOf(await download(page, 'Download my data'));
    expect(content.collections.concepts).toHaveLength(72);
    expect(content.collections.concepts[0].updatedAt).toBe('yesterday');
    await expect(page.getByRole('status').filter({ hasText: 'Downloaded' })).toBeVisible();
  });
});
