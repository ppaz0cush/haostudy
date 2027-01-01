import type { Page } from '@playwright/test';
import { addDrawing, openNewDrawing } from './canvas';
import { expect, newConcept, test, waitUntilSaved } from './fixtures';

const PASSWORD = 'correct horse battery';
const main = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const password = (page: Page) => page.getByRole('textbox', { name: /password/i });

async function choosePassword(page: Page): Promise<void> {
  await password(page).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(main(page)).toBeVisible();
}

test.describe('the first start', () => {
  test.use({ startWith: 'nothing', allowErrors: /status of (401|403)/ });

  test('asks for a password, which protects everything from then on', async ({ page, browser }) => {
    await page.goto('/trash');
    await expect(page.getByText('Choose a password')).toBeVisible();
    await password(page).fill('8 is few');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await password(page).fill('9 is fine');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
    await choosePassword(page);
    // The address stays what it was.
    await expect(page).toHaveURL(/\/trash$/);
    await page.goto('/folders/fol_everything');
    await newConcept(page, 'My first idea');
    await waitUntilSaved(page);

    const { origin } = new URL(page.url());
    const other = await (await browser.newContext()).newPage();
    await other.goto(`${origin}/folders/fol_everything`);
    await password(other).fill('something else');
    await other.keyboard.press('Enter');
    await expect(other.getByRole('alert')).toContainText('The password is not correct');
    await password(other).fill(PASSWORD);
    await other.keyboard.press('Enter');
    await expect(other.getByRole('row', { name: /My first idea/ })).toBeVisible();
    await other.context().close();
  });

  test('begins with a folder and the kinds of line, and offers example content', async ({
    page,
  }) => {
    await page.goto('/folders/fol_everything');
    await choosePassword(page);
    await expect(main(page).getByRole('link', { name: 'Everything', exact: true })).toBeVisible();
    await page.getByRole('button', { name: /example/i }).click();
    await expect(page.getByRole('link', { name: 'Cache', exact: true })).toBeVisible({
      timeout: 30_000,
    });
  });
});

test('the browser offers a window of its own for the app', async ({ page }) => {
  await page.goto('/folders/fol_everything');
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
    await page.goto('/folders/fol_everything?peek=concept:cpt_raft');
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
    await page.goto('/folders/fol_everything?peek=concept:cpt_raft');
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
    await page.goto('/folders/fol_everything');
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
      await page.goto('/concepts/cpt_raft');
      await page.locator('.bn-editor').click();
      await openNewDrawing(page);
    }

    test('a dialog that is missing leaves the page alone', async ({ page }) => {
      await page.route('**/assets/ShortcutsDialog-*.js', (route) => route.abort());
      await page.goto('/folders/fol_everything');
      await expect(page.getByRole('row').nth(3)).toBeVisible();
      await page.keyboard.press('Shift+?');
      const failure = page.getByRole('dialog', { name: 'This could not be shown' });
      await failure.getByRole('button', { name: 'Close', exact: true }).last().click();
      await expect(failure).toHaveCount(0);
      await expect(page.getByRole('row').nth(3)).toBeVisible();
    });

    test('every page was fetched in advance', async ({ page, context }) => {
      const last = page.waitForResponse(/\/ShortcutsDialog-/);
      await page.goto('/folders/fol_everything');
      await last;
      await page.waitForLoadState('networkidle');
      await context.setOffline(true);
      const row = page.getByRole('row').nth(3);
      await row.click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Version history' }).click();
      const history = page.getByRole('dialog', { name: 'Version history' });
      await history.getByRole('button', { name: 'Close' }).click();
      await row.click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Explore' }).click();
      await expect(page.locator('.react-flow__node').first()).toBeVisible();
      for (const name of ['Everything', 'Trash', 'AI activity', 'Settings']) {
        await main(page).getByRole('link', { name, exact: true }).click();
        await expect(page).toHaveTitle(new RegExp(name));
      }
    });

    test('because it was opened in the middle of an update, it tries again on its own', async ({
      page,
    }) => {
      const missing = { status: 404 };
      await page.route('**/assets/index-*.js', (route) => route.fulfill(missing), { times: 1 });
      await page.goto('/folders/fol_everything');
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
      // The address says which drawing was open.
      await expect(canvas(page).locator('canvas.interactive')).toBeVisible();
    });

    test('without a connection, it can be fetched later', async ({ page, context }) => {
      await page.route('**/assets/SafeEditor-*.js', (route) => route.abort());
      await page.goto('/concepts/cpt_cache');
      await expect(page.getByText('The editor could not be loaded')).toBeVisible();
      // What was written can be read meanwhile.
      await expect(page.locator('.doc')).toContainText('A fast copy');
      await expect(page.locator('.bn-editor')).toHaveCount(0);
      await page.unrouteAll();
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.locator('.bn-editor')).toContainText('A fast copy');

      await page.locator('.bn-editor').click();
      await page.keyboard.press('Control+End');
      await page.keyboard.press('Enter');
      const drawing = await addDrawing(page);

      // The search was fetched in advance, and the canvas was not.
      await page.waitForLoadState('networkidle');
      await context.setOffline(true);
      await page.keyboard.press('Control+k');
      await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible();
      await page.keyboard.press('Escape');
      await drawing.click();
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
    await page.route('/folders/fol_everything', async (route) => {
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
    await page.goto('/folders/fol_everything');
    await blocked;
    await expect(page.getByRole('row').nth(3)).toBeVisible();
    // Longer than the page waits before it tries again.
    await page.waitForTimeout(4000);
    expect(loads).toBe(1);
  });
});
