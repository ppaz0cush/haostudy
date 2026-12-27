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
    await password(page).fill('8 is few');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await password(page).fill('9 is fine');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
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

  test('a tab that still offers to begin does not put aside what was written since', async ({
    page,
    context,
  }) => {
    await fillBrowser(page);
    await page.goto('/knowledge');
    await choosePassword(page);
    const [asked, returned] = [await context.newPage(), await context.newPage()];
    const choiceOf = (tab: Page) => tab.getByRole('button', { name: /Take over the data/ });
    for (const tab of [asked, returned]) {
      await tab.goto('/knowledge');
      await expect(choiceOf(tab)).toBeVisible();
    }

    await choiceOf(page).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'New concept' }).first().click();
    await page.keyboard.type('Written after the move');
    await page.keyboard.press('Enter');
    await waitUntilSaved(page);

    await choiceOf(asked).click();
    await returned.evaluate(() => window.dispatchEvent(new Event('focus')));
    for (const tab of [asked, returned]) {
      await expect(tab.getByRole('row', { name: /Written after the move/ })).toBeVisible();
    }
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

test('the browser offers a window of its own for the app', async ({ page }) => {
  await page.goto('/knowledge');
  const browser = await page.context().newCDPSession(page);
  const { data, errors } = await browser.send('Page.getAppManifest');
  expect(errors).toEqual([]);
  expect(JSON.parse(data ?? '')).toMatchObject({ name: 'HaoStudy', display: 'standalone' });
  const { installabilityErrors } = await browser.send('Page.getInstallabilityErrors');
  expect(installabilityErrors).toEqual([]);
});

test.describe('while the user is working', () => {
  test.use({ allowErrors: /status of 401|The clipboard is locked/ });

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

  test('the app is updated, and no letter gets lost', async ({ page }) => {
    await page.goto('/knowledge?peek=concept:cpt_redis-functions');
    await page.route('**/changes', (route) =>
      route.fulfill({
        status: 409,
        json: { error: { code: 'outdated_app', message: 'HaoStudy was updated' } },
      }),
    );
    const editor = page.getByRole('complementary', { name: 'Concept' }).locator('.bn-editor');
    await editor.click();
    await page.keyboard.type('Written with the old version,');
    const bar = page.getByRole('alert');
    await expect(bar).toContainText('HaoStudy was updated');
    // Nothing takes the keyboard away from whoever is writing.
    await page.keyboard.type(' and written on.');
    await expect(page.getByRole('dialog', { name: 'HaoStudy was updated' })).toHaveCount(0);
    await page.unroute('**/changes');
    await bar.getByRole('button', { name: 'Reload' }).click();
    await expect(editor).toContainText('Written with the old version, and written on.');
    await waitUntilSaved(page);
  });

  test('an action that fails unexpectedly says so', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('The clipboard is locked'));
    });
    await page.goto('/knowledge');
    await page.getByRole('row').nth(3).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Copy link' }).click();
    await expect(page.getByText('That did not work')).toBeVisible();
    await expect(page.getByText('The clipboard is locked.')).toBeVisible();
  });

  test.describe('and a part of the app cannot be fetched', () => {
    // The browser reports every file that it does not get.
    test.use({ allowErrors: /Failed to (load resource|fetch)|unload is not allowed/ });
    const updated = (page: Page) => page.getByRole('dialog', { name: 'HaoStudy was updated' });
    const canvas = (page: Page) => page.getByRole('dialog', { name: 'Drawing', exact: true });

    async function insertDrawing(page: Page): Promise<void> {
      await page.goto('/concepts/cpt_redis-functions');
      await page.locator('.bn-editor').click();
      await page.keyboard.type('/whiteboard');
      await expect(page.getByRole('option', { name: /Drawing/ })).toBeVisible();
      await page.keyboard.press('Enter');
    }

    test('a dialog that is missing leaves the page alone', async ({ page }) => {
      await page.route('**/assets/ShortcutsDialog-*.js', (route) => route.abort());
      await page.goto('/questions');
      await expect(page.getByRole('row').nth(3)).toBeVisible();
      await page.keyboard.press('Shift+?');
      const failure = page.getByRole('dialog', { name: 'This could not be shown' });
      await failure.getByRole('button', { name: 'Close', exact: true }).last().click();
      await expect(failure).toHaveCount(0);
      await expect(page.getByRole('row').nth(3)).toBeVisible();
    });

    test('every page was fetched in advance', async ({ page, context }) => {
      const last = page.waitForResponse(/\/ShortcutsDialog-/);
      await page.goto('/knowledge');
      await last;
      await page.waitForLoadState('networkidle');
      await context.setOffline(true);
      const row = page.getByRole('row').nth(3);
      await row.click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Version history' }).click();
      const history = page.getByRole('dialog', { name: 'Version history' });
      await history.getByRole('button', { name: 'Close' }).click();
      await row.click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Explore connections' }).click();
      await expect(page.locator('.react-flow__node').first()).toBeVisible();
      for (const name of ['Questions', 'Boards', 'Revision', 'Trash', 'Settings']) {
        await main(page).getByRole('link', { name, exact: true }).click();
        await expect(page).toHaveTitle(new RegExp(name));
      }
    });

    test('because it was opened in the middle of an update, it tries again on its own', async ({
      page,
    }) => {
      const missing = { status: 404 };
      await page.route('**/assets/index-*.js', (route) => route.fulfill(missing), { times: 1 });
      await page.goto('/knowledge');
      await expect(page.getByText('HaoStudy could not be loaded')).toBeVisible();
      await expect(page.getByRole('row').nth(3)).toBeVisible();
    });

    test('because of an update, it asks to be loaded again', async ({ page }) => {
      await page.route('**/assets/excalidraw-*.js', (route) => route.fulfill({ status: 404 }));
      await insertDrawing(page);
      // Only now, because the page itself comes from the same address.
      const failure = canvas(page).getByText('The drawing could not be opened');
      await expect(failure).toBeVisible();
      await expect(updated(page)).toHaveCount(0);
      await page.route('/', (route) =>
        route.fulfill({ body: '<script type="module" src="/assets/index-new.js"></script>' }),
      );
      await canvas(page).getByRole('button', { name: 'Try again' }).click();
      await expect(updated(page).getByRole('button', { name: 'Reload' })).toBeVisible();
      await page.unrouteAll();
      await updated(page).getByRole('button', { name: 'Reload' }).click();
      await page.getByRole('button', { name: /^Open/ }).click();
      await expect(canvas(page).locator('canvas.interactive')).toBeVisible();
    });

    test('without a connection, it can be fetched later', async ({ page, context }) => {
      await page.route('**/assets/SafeEditor-*.js', (route) => route.abort());
      await page.goto('/concepts/cpt_redis');
      await expect(page.getByText('The editor could not be loaded')).toBeVisible();
      // What was written can be read meanwhile.
      await expect(page.locator('.doc')).toContainText('Redis');
      await expect(page.locator('.bn-editor')).toHaveCount(0);
      await page.unrouteAll();
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.locator('.bn-editor')).toContainText('Redis');

      // The search was fetched in advance, and the canvas was not.
      await page.waitForLoadState('networkidle');
      await context.setOffline(true);
      await page.keyboard.press('Control+k');
      await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible();
      await page.keyboard.press('Escape');
      await page.locator('.bn-editor').click();
      await page.keyboard.press('Control+End');
      await page.keyboard.press('Enter');
      await page.keyboard.type('/whiteboard');
      await expect(page.getByRole('option', { name: /Drawing/ })).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(canvas(page).getByText('The drawing could not be opened')).toBeVisible();
      await expect(updated(page)).toHaveCount(0);
      await context.setOffline(false);
      await canvas(page).getByRole('button', { name: 'Try again' }).click();
      await expect(canvas(page).locator('canvas.interactive')).toBeVisible();
    });
  });
});

test.describe('a script that somebody else has added to the page', () => {
  // Chrome does not let a page that comes from a test, and not from a server, open a WebSocket.
  test.use({ allowErrors: /statistics\.example.*Content Security Policy|LOCAL_NETWORK_ACCESS/ });

  // Cloudflare does that for its statistics on a domain of the user, and the policy of the app blocks the script.
  test('does not make the page load again and again', async ({ page }) => {
    let loads = 0;
    await page.route('/knowledge', async (route) => {
      loads += 1;
      const response = await route.fetch();
      const script = '<script defer src="https://statistics.example/beacon.js"></script>';
      await route.fulfill({
        response,
        body: (await response.text()).replace('</body>', `${script}</body>`),
      });
    });
    const blocked = page.waitForEvent('console', (message) =>
      message.text().includes('statistics.example'),
    );
    await page.goto('/knowledge');
    await blocked;
    await expect(page.getByRole('row').nth(3)).toBeVisible();
    // Longer than the page waits before it tries again.
    await page.waitForTimeout(4000);
    expect(loads).toBe(1);
  });
});
