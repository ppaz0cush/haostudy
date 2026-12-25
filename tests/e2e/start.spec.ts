import type { Page } from '@playwright/test';
import { expect, test, waitUntilSaved } from './fixtures';

const PASSWORD = 'correct horse battery';
const main = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const password = (page: Page) => page.getByRole('textbox', { name: /password/i });

async function choosePassword(page: Page): Promise<void> {
  await password(page).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Welcome to HaoStudy')).toBeVisible();
}

const dates = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' };
const oldConcept = {
  ...dates,
  id: 'cpt_old',
  title: 'Years of notes',
  description: '  Spaces and  mistaks stay ',
  documentId: 'doc_old',
  topicIds: ['top_gone'],
  references: [],
  status: 'needs-review',
  priority: 'high',
  archivedAt: null,
  datesSetAt: null,
};
const oldDocument = {
  ...dates,
  id: 'doc_old',
  format: 'blocks',
  formatVersion: 1,
  blocks: [
    {
      id: 'b1',
      type: 'paragraph',
      props: {},
      content: [{ type: 'text', text: 'Written long ago', styles: { bold: true } }],
      children: [],
    },
    { id: 'b2', type: 'image', props: { url: 'attachment:att_old', caption: '' }, children: [] },
  ],
  plainText: 'Written long ago',
};

/** The data of a version from before the server, as it is in the browser of the user. */
async function fillBrowser(page: Page): Promise<void> {
  // The database belongs to the address, so it can be filled before the app starts.
  await page.goto('/favicon.svg');
  await page.evaluate(
    ([concept, document]) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('haostudy', 40);
        const tables = ['concepts', 'documents', 'drawings', 'attachments', 'questions', 'boards'];
        request.addEventListener('upgradeneeded', () => {
          for (const name of tables) request.result.createObjectStore(name, { keyPath: 'id' });
          request.result.createObjectStore('meta', { keyPath: 'key' });
        });
        request.addEventListener('error', () => reject(request.error));
        request.addEventListener('success', () => {
          const transaction = request.result.transaction([...tables, 'meta'], 'readwrite');
          transaction.objectStore('concepts').put(concept);
          transaction.objectStore('documents').put(document);
          const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>';
          transaction.objectStore('attachments').put({
            id: 'att_old',
            name: 'old.svg',
            mimeType: 'image/svg+xml',
            size: svg.length,
            blob: new Blob([svg], { type: 'image/svg+xml' }),
            createdAt: concept.createdAt,
          });
          transaction.objectStore('meta').put({ key: 'workspace', id: 'w1', replacedAt: null });
          transaction.addEventListener('complete', () => {
            request.result.close();
            resolve();
          });
        });
        const late = { ...concept, id: 'cpt_late', title: 'Never stored', documentId: null };
        const entries = [{ table: 'concepts', id: 'cpt_late', value: late, at: concept.updatedAt }];
        localStorage.setItem(
          'haostudy:unsaved:abc',
          JSON.stringify({ version: 4, workspaceId: 'w1', entries }),
        );
      }),
    [oldConcept, oldDocument] as const,
  );
}

test.describe('the first start', () => {
  test.use({ startWith: 'nothing', allowErrors: /status of (401|403)/ });

  test('asks for a password, which protects everything from then on', async ({ page, browser }) => {
    await page.goto('/boards');
    await expect(page.getByText('Choose a password')).toBeVisible();
    await password(page).fill('too short');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await choosePassword(page);
    await page.getByRole('button', { name: /Start empty/ }).click();
    // The address stays what it was.
    await expect(main(page)).toBeVisible();
    await expect(page).toHaveURL(/\/boards$/);
    await page.goto('/knowledge');
    await page.getByRole('button', { name: 'New concept' }).first().click();
    await page.keyboard.type('My first idea');
    await page.keyboard.press('Enter');
    await waitUntilSaved(page);

    const { origin } = new URL(page.url());
    const other = await (await browser.newContext()).newPage();
    await other.goto(`${origin}/knowledge`);
    await password(other).fill('something else');
    await other.keyboard.press('Enter');
    await expect(other.getByRole('alert')).toContainText('The password is not correct');
    await password(other).fill(PASSWORD);
    await other.keyboard.press('Enter');
    await expect(other.getByRole('row', { name: /My first idea/ })).toBeVisible();
    await other.context().close();
  });

  test('takes over what an earlier version has stored in this browser', async ({ page }) => {
    await fillBrowser(page);
    await page.goto('/knowledge');
    await choosePassword(page);
    const choice = page.getByRole('button', { name: /Take over the data from this browser/ });
    await expect(choice).toContainText('1 concept, 0 questions and 0 boards');
    await choice.click();
    await expect(page.getByText('Everything was copied')).toBeVisible();
    await expect(page.getByRole('listitem')).toHaveText(
      '2 records with a reference to something that does not exist were corrected',
    );
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('row', { name: /Never stored/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /Years of notes/ })).toContainText('Editing');
    await page.goto('/concepts/cpt_old');
    await expect(page.locator('.bn-editor strong')).toHaveText('Written long ago');
    await expect(page.locator('.bn-editor img')).toHaveJSProperty('naturalWidth', 40);
    // The original is still there, exactly as it was.
    const original = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.open('haostudy');
          request.addEventListener('success', () => {
            const all = request.result.transaction('concepts').objectStore('concepts').getAll();
            all.addEventListener('success', () => resolve(all.result));
          });
        }),
    );
    expect(original).toEqual([oldConcept]);
  });

  test('restores a backup of an earlier version', async ({ page }) => {
    await page.goto('/knowledge');
    await choosePassword(page);
    await page
      .getByLabel('Backup file')
      .setInputFiles({ name: 'notes.json', mimeType: 'text/plain', buffer: Buffer.from('{}') });
    await expect(page.getByRole('alert')).toContainText('not a HaoStudy backup');
    await page.getByLabel('Backup file').setInputFiles('src/data/earlier-versions/version-2.json');
    await expect(page.getByRole('row', { name: /Kafka/ })).toBeVisible();
  });
});

test.describe('while the user is working', () => {
  test.use({ allowErrors: /status of 401/ });

  test('the session ends, and nothing gets lost', async ({ page, server }) => {
    await page.goto('/knowledge?peek=concept:cpt_redis-functions');
    const editor = page.getByRole('complementary', { name: 'Concept' }).locator('.bn-editor');
    await editor.click();
    await server.setPassword(PASSWORD);
    await server.db.prepare('DELETE FROM sessions').run();
    await page.keyboard.type('Written without a session.');
    const dialog = page.getByRole('dialog', { name: 'Sign in again' });
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('could not be saved');

    // It can be put aside, for example to copy something.
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole('alert').getByRole('button', { name: 'Sign in' }).click();
    await password(page).fill(PASSWORD);
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await waitUntilSaved(page);
    await page.reload();
    await expect(editor).toContainText('Written without a session.');
  });

  test('the app is updated, and the page asks to be loaded again', async ({ page }) => {
    await page.goto('/knowledge?peek=concept:cpt_redis-functions');
    await page.route('**/changes', (route) =>
      route.fulfill({
        status: 409,
        json: { error: { code: 'outdated_app', message: 'HaoStudy was updated' } },
      }),
    );
    const editor = page.getByRole('complementary', { name: 'Concept' }).locator('.bn-editor');
    await editor.click();
    await page.keyboard.type('Written with the old version.');
    const dialog = page.getByRole('dialog', { name: 'HaoStudy was updated' });
    await expect(dialog).toBeVisible();
    await page.unroute('**/changes');
    await dialog.getByRole('button', { name: 'Reload' }).click();
    await expect(editor).toContainText('Written with the old version.');
    await waitUntilSaved(page);
  });
});
