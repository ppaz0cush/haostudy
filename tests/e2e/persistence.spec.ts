import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import type { Download, Page } from '@playwright/test';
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

async function startEmpty(page: Page): Promise<void> {
  await page.goto('/settings/data');
  await page.getByRole('button', { name: 'Start empty…' }).click();
  await page.getByRole('button', { name: 'Start empty', exact: true }).click();
  await expect(page.getByText('0 concepts, 0 connections')).toBeVisible();
}

const TABLES = [
  'topics',
  'concepts',
  'relationshipTypes',
  'relationships',
  'boards',
  'boardNodes',
  'questions',
  'questionReviews',
  'savedViews',
  'documents',
  'drawings',
  'attachments',
  'meta',
];

/** Puts records into the database without the app, as another version of it would have done. */
const writeDatabase = (page: Page, version: number, records: Record<string, object[]>) =>
  page.evaluate(
    ([dataVersion, tables, content]) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('haostudy', dataVersion * 10);
        request.addEventListener('upgradeneeded', () => {
          for (const name of tables) {
            if (request.result.objectStoreNames.contains(name)) continue;
            request.result.createObjectStore(name, { keyPath: name === 'meta' ? 'key' : 'id' });
          }
        });
        request.addEventListener('error', () => reject(request.error));
        request.addEventListener('success', () => {
          const transaction = request.result.transaction(Object.keys(content), 'readwrite');
          for (const [name, rows] of Object.entries(content)) {
            for (const row of rows) transaction.objectStore(name).put(row);
          }
          transaction.addEventListener('complete', () => resolve(request.result.close()));
        });
      }),
    [version, TABLES, records] as const,
  );

const dates = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const oldConcept = {
  ...dates,
  id: 'cpt_old',
  title: 'Years of notes',
  description: '',
  documentId: null,
  topicIds: [],
  references: [],
  status: 'needs-review',
  priority: 'high',
  archivedAt: null,
  datesSetAt: null,
};
const workspace = { key: 'workspace', id: 'w1', replacedAt: null };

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
    const backup = await download(page, 'Download');
    const content = await contentOf(backup);
    expect(content.collections.concepts.length).toBeGreaterThan(500);
    expect(JSON.stringify(content.documents)).toContain('Part of the backup.');
    await expect(page.getByText(/^Last downloaded/)).toBeVisible();

    await startEmpty(page);
    await page.goto('/knowledge');
    await expect(page.getByText('No concepts yet')).toBeVisible();

    await page.goto('/settings/data');
    await page.getByLabel('Backup file').setInputFiles(await backup.path());
    await page.getByRole('button', { name: 'Restore backup' }).click();
    await expect(page.getByText(/^539 concepts, 2/)).toBeVisible();
    await page.goto('/concepts/cpt_rate-limiting');
    await expect(page.locator('.bn-editor')).toContainText('Part of the backup.');

    // Going back leads to the empty workspace from before the restore.
    await page.goto('/settings/data');
    await page.getByRole('button', { name: 'Bring back…' }).first().click();
    await page.getByRole('button', { name: 'Bring back', exact: true }).click();
    await expect(page.getByText('0 concepts, 0 connections')).toBeVisible();
  });

  test('a backup of the first version can still be restored', async ({ page }) => {
    await page.goto('/settings/data');
    await page.getByLabel('Backup file').setInputFiles('src/data/earlier-versions/version-1.json');
    await page.getByRole('button', { name: 'Restore backup' }).click();
    await expect(page.getByText('3 concepts, 2 connections, 2 questions, 1 board')).toBeVisible();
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
    await expect(page.getByText(/^540 concepts, 2/)).toBeVisible();
    await page.goto('/knowledge');
    await page.getByLabel('Filter concepts').fill('my own years');
    await expect(page.getByRole('row', { name: /My own years of notes/ })).toBeVisible();
  });

  test('a backup that fails or cannot be restored is reported', async ({ page }) => {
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
    await expect(page.getByText('No backup was downloaded yet.')).toBeVisible();

    // As after a visit with an older version, which did not know the status of questions yet.
    await writeDatabase(page, 6, {
      questions: [{ id: 'qst_old', title: 'Asked with an older version', ...dates }],
    });
    await page.reload();
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await expect(page.getByText('This backup could not be restored')).toBeVisible();
    await expect(page.getByText(/questions #\d+/)).toBeVisible();
    await contentOf(await download(page, 'Download anyway'));
    await expect(page.getByText('No backup was downloaded yet.')).toBeVisible();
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

test.describe('data of other versions', () => {
  // The browser reports the errors that these tests are about.
  test.use({ allowErrors: [/Error|haostudy|database/i] });
  // The database belongs to the address, so it can be filled before the app starts.
  test.beforeEach(async ({ page }) => {
    await page.goto('/favicon.svg');
  });

  test('is updated, and what was there before can be brought back', async ({ page }) => {
    await writeDatabase(page, 4, { concepts: [oldConcept], meta: [workspace] });
    await page.goto('/knowledge');
    await expect(page.getByRole('row', { name: /Years of notes/ })).toContainText('Editing');
    await page.goto('/settings/data');
    const earlier = page.getByRole('region', { name: 'Earlier data' });
    await expect(earlier).toContainText('Before the update on');
    await expect(earlier).toContainText('1 concept, 0 questions');
    await earlier.getByRole('button', { name: /^Actions/ }).click();
    const started = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'Download as backup' }).click();
    const content = await contentOf(await started);
    expect(content.schemaVersion).toBe(4);
    expect(content.collections.concepts).toEqual([oldConcept]);
  });

  test('can be downloaded when the update fails, and stays as it was', async ({ page }) => {
    const damaged = { id: 'viw_1', name: 'Damaged', scope: 'concepts', filter: {}, layout: null };
    const before = { concepts: [oldConcept], savedViews: [damaged], meta: [workspace] };
    await writeDatabase(page, 4, before);
    await page.goto('/knowledge');
    await expect(page.getByText('Your data could not be updated for this version')).toBeVisible();
    const content = await contentOf(await download(page, 'Download my data'));
    expect(content.schemaVersion).toBe(4);
    expect(content.collections).toMatchObject({ concepts: [oldConcept], savedViews: [damaged] });
    await expect(page.getByRole('status')).toContainText('Downloaded');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Your data could not be updated for this version')).toBeVisible();
  });

  test('is not opened when a newer version wrote it', async ({ page }) => {
    await writeDatabase(page, 99, { concepts: [oldConcept], meta: [workspace] });
    await page.goto('/knowledge');
    await expect(page.getByText('This data needs a newer version of HaoStudy')).toBeVisible();
    const content = await contentOf(await download(page, 'Download my data'));
    expect(content).toMatchObject({ schemaVersion: 99, collections: { concepts: [oldConcept] } });
  });

  test('waits for a tab that does not let go of it', async ({ page, context }) => {
    await writeDatabase(page, 5, { concepts: [oldConcept], meta: [workspace] });
    // Nobody in this tab reacts when the data is needed elsewhere, as when the browser froze it.
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          indexedDB.open('haostudy').addEventListener('success', () => resolve(undefined));
        }),
    );
    const app = await context.newPage();
    await app.goto('/knowledge');
    await expect(app.getByText('Close all other HaoStudy tabs')).toBeVisible();
    await page.close();
    await expect(app.getByRole('row', { name: /Years of notes/ })).toBeVisible();
  });

  test('can be downloaded from a page that breaks', async ({ page }) => {
    const board = { id: 'brd_1', name: 'Damaged', description: '', topicIds: null, ...dates };
    await writeDatabase(page, 6, { concepts: [oldConcept], boards: [board], meta: [workspace] });
    await page.goto('/boards/brd_1');
    await expect(page.getByText('This page ran into a problem')).toBeVisible();
    const content = await contentOf(await download(page, 'Download my data'));
    expect(content.collections).toMatchObject({ concepts: [oldConcept], boards: [board] });
  });
});
