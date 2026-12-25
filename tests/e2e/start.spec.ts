import type { Page } from '@playwright/test';
import { fillBrowser, oldConcept, storedConcepts } from './earlier-version';
import { expect, test, waitUntilSaved } from './fixtures';

const PASSWORD = 'correct horse battery';
const main = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const password = (page: Page) => page.getByRole('textbox', { name: /password/i });

async function choosePassword(page: Page): Promise<void> {
  await password(page).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Welcome to HaoStudy')).toBeVisible();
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
    expect(await storedConcepts(page)).toEqual([oldConcept]);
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
