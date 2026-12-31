import type { Page } from '@playwright/test';
import { expect, test, waitUntilSaved } from './fixtures';

/** What the server sends along when somebody types an address into the browser. */
const visit = (page: Page, path: string) =>
  page.request.get(path, { headers: { 'Sec-Fetch-Mode': 'navigate' } });

/** Any file of the app whose name contains a hash. */
async function hashedFile(page: Page): Promise<string> {
  const [, path = ''] = /src="(\/assets\/[^"]+\.js)"/.exec(await (await visit(page, '/')).text())!;
  return path;
}

test.describe('the page', () => {
  test('is protected at every address, and stays out of search engines', async ({ page }) => {
    for (const path of ['/', '/index.html', '/concepts/cpt_redis-functions', '/render']) {
      const response = await visit(page, path);
      expect(response.ok(), path).toBe(true);
      expect(response.headers(), path).toMatchObject({
        'content-security-policy': expect.stringMatching(/default-src 'none'.*frame-ancestors/),
        'x-frame-options': 'DENY',
        'x-content-type-options': 'nosniff',
        'x-robots-tag': 'noindex, nofollow',
      });
    }
  });

  test('is asked for again at every visit, and its files are not', async ({ page }) => {
    const cacheOf = async (path: string) => (await visit(page, path)).headers()['cache-control'];
    expect(await cacheOf('/')).toBe('public, max-age=0, must-revalidate');
    expect(await cacheOf('/concepts')).toBe('public, max-age=0, must-revalidate');
    expect(await cacheOf('/render')).toBe('public, max-age=0, must-revalidate');
    expect(await cacheOf(await hashedFile(page))).toBe('public, max-age=31536000, immutable');
    const font = '/excalidraw/fonts/Assistant/Assistant-Regular.woff2';
    expect(await cacheOf(font)).toBe('public, max-age=2592000');
  });

  test('says that a file of an earlier version is gone, and never sends the page instead', async ({
    page,
  }) => {
    const response = await page.request.get('/assets/Earlier-12345678.js');
    expect(response.status()).toBe(404);
    expect(response.headers()['cache-control']).toBe('no-store');
  });

  test('has the right theme before anything else is loaded', async ({ page }) => {
    await page.goto('/settings/appearance');
    await page.getByText('Light', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const script = Promise.withResolvers<void>();
    await page.route('**/assets/*.js', async (route) => {
      await script.promise;
      await route.continue();
    });
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('#root')).toBeEmpty();
    script.resolve();
    await expect(page.locator('#root')).not.toBeEmpty();
  });
});

test.describe('other websites', () => {
  test('cannot show the app inside of their own page', async ({ page, baseURL }) => {
    await page.goto('about:blank');
    await page.setContent(`<iframe src="${baseURL}/"></iframe>`);
    await expect.poll(() => page.frames()[1]?.url()).toMatch(/^chrome-error:/);
  });
});

test('files that can contain scripts get no access to the app', async ({ page, context }) => {
  await page.goto('/concepts/cpt_redis-functions');
  const editor = page.locator('.bn-editor');
  await editor.click();
  const paste = (name: string, type: string, text: string) =>
    editor.evaluate(
      (element, [fileName, fileType, content]) => {
        const clipboardData = new DataTransfer();
        clipboardData.items.add(new File([content!], fileName!, { type: fileType! }));
        const options = { bubbles: true, cancelable: true, clipboardData };
        element.dispatchEvent(new ClipboardEvent('paste', options));
      },
      [name, type, text],
    );
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script/></svg>';
  await paste('picture.svg', 'image/svg+xml', svg);
  await expect(editor.locator('img')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await paste('article.html', 'text/html', '<p>An article</p><script></script>');
  await expect(editor.getByText('article.html')).toBeVisible();
  await waitUntilSaved(page);

  // The fundamentals have ordinary links, and the menu of the browser offers to open those in a new tab.
  await page.goto('/topics/top_redis');
  await page.getByRole('button', { name: 'Choose concepts' }).click();
  await page.getByRole('combobox', { name: 'Concepts' }).fill('redis functions');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const section = page.getByRole('region', { name: 'Redis Functions' });
  const image = await section.getByRole('img').getAttribute('src');
  const article = await section.getByRole('link', { name: 'article.html' }).getAttribute('href');

  const tab = await context.newPage();
  await tab.goto(image!);
  expect(await tab.evaluate(() => window.origin)).toBe('null');
  await expect(tab.goto(article!)).rejects.toThrow('Download is starting');
});
