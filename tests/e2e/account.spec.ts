import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { addStoredBlocks } from './stored';

const PASSWORD = 'correct horse battery';

const signIn = async (page: Page, password = PASSWORD) => {
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.keyboard.press('Enter');
};
const browsers = (page: Page) =>
  page.getByRole('region', { name: 'Signed-in browsers' }).getByRole('button', {
    name: /^Sign out/,
  });

/** Another computer, on which the user has signed in as well. */
async function openElsewhere(browser: Browser, url: string): Promise<Page> {
  const context = await browser.newContext({ userAgent: 'Firefox/140.0 (Windows NT 10.0)' });
  const page = await context.newPage();
  await page.goto(url);
  await signIn(page);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  return page;
}

test.describe('account', () => {
  // The browser reports a refused password, and what a browser asks for after it was signed out.
  test.use({ allowErrors: /status of (401|403)/ });

  test.beforeEach(async ({ page, server }) => {
    await server.setPassword(PASSWORD);
    await page.goto('/settings/account');
  });

  test('a new password signs out all other browsers', async ({ page, browser }) => {
    const elsewhere = await openElsewhere(browser, page.url());
    await page.reload();
    await expect(browsers(page)).toHaveCount(2);

    const open = page.getByRole('button', { name: 'Change password…' });
    await open.click();
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await page.keyboard.press('Enter');
    // Everything works with the keyboard, and a wrong password can be typed again at once.
    await page.keyboard.type('something else');
    await page.getByLabel('New password').fill('nine char');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Change the password' });
    await expect(dialog.getByRole('alert')).toContainText('The password is not correct');
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('All other browsers were signed out.')).toBeVisible();
    await expect(browsers(page)).toHaveCount(1);

    await elsewhere.reload();
    await signIn(elsewhere);
    await expect(elsewhere.getByRole('alert')).toContainText('The password is not correct');
    await signIn(elsewhere, 'nine char');
    await expect(browsers(elsewhere)).toHaveCount(2);
    await elsewhere.context().close();
  });

  test('another browser is signed out from here', async ({ page, browser }) => {
    const elsewhere = await openElsewhere(browser, page.url());
    await page.reload();
    await page.getByRole('button', { name: 'Sign out Firefox on Windows' }).click();
    await expect(browsers(page)).toHaveCount(1);
    await elsewhere.reload();
    await expect(elsewhere.getByRole('textbox', { name: 'Password' })).toBeVisible();
    await elsewhere.context().close();
  });
});

test.describe('signing out', () => {
  test.use({ allowErrors: /status of (401|503)|ERR_CACHE_MISS/ });

  test('waits until everything is saved', async ({ page, server }) => {
    await server.setPassword(PASSWORD);
    await page.goto('/settings/topics');
    await page.route('**/changes', (route) =>
      route.fulfill({ status: 503, json: { error: { code: 'internal', message: 'No service' } } }),
    );
    const topic = page
      .getByRole('region', { name: 'Topics' })
      .getByLabel('Name of the topic')
      .first();
    await topic.fill('Renamed while offline');
    await topic.press('Enter');
    await page.getByRole('link', { name: 'Account' }).click();
    await page.getByRole('button', { name: 'Sign out of this browser' }).click();

    const dialog = page.getByRole('dialog', { name: 'Not everything is saved yet' });
    await expect(dialog).toContainText('The server does not have your last change.');
    await page.unroute('**/changes');
    await dialog.getByRole('button', { name: 'Try again' }).click();
    await signIn(page);
    await page.getByRole('link', { name: 'Topics', exact: true }).click();
    await expect(topic).toHaveValue('Renamed while offline');
  });

  test('leaves no images behind, and signing in again is enough for all tabs', async ({
    page,
    context,
    server,
  }) => {
    await server.setPassword(PASSWORD);
    await page.goto('/concepts/cpt_raft');
    const id = await page.evaluate(async () => {
      const body = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
      const headers = { 'Content-Type': 'image/svg+xml' };
      const response = await fetch('/api/v1/files?name=x.svg', { method: 'POST', headers, body });
      return ((await response.json()) as { id: string }).id;
    });
    await addStoredBlocks(server, 'cpt_raft', [
      { id: 'i', type: 'image', props: { url: `attachment:${id}` }, children: [] },
    ]);
    await server.db.prepare("DELETE FROM sessions WHERE name = 'Another computer'").run();
    const image = page.waitForResponse(/attachments\/[^/]+\/content$/);
    await page.reload();
    const address = (await image).url();
    const isKept = () =>
      page.evaluate(async (url) => {
        const options: RequestInit = { cache: 'only-if-cached', mode: 'same-origin' };
        return (await fetch(url, options).catch(() => null))?.ok ?? false;
      }, address);
    expect(await isKept()).toBe(true);
    const another = await context.newPage();
    await another.goto('/settings/account');

    await page.goto('/settings/account');
    await page.getByRole('button', { name: 'Sign out of this browser' }).click();
    await expect(page.getByRole('textbox', { name: 'Password' })).toBeVisible();
    expect(await isKept()).toBe(false);

    await signIn(page);
    await expect(browsers(page)).toHaveCount(1);
    await another.reload();
    await expect(browsers(another)).toHaveCount(1);
  });
});
