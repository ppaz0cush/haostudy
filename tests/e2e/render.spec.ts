import type { Browser, Page } from '@playwright/test';
import { expect, sidebar, test, visit } from './fixtures';
import { cookieNameAt } from './server';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const html = (title: string, body = `<h1>${title}</h1>`) =>
  `<!doctype html>\n<html><head><title>${title}</title></head><body>${body}</body></html>`;
const row = (page: Page, name: string | RegExp) => page.getByRole('row', { name });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });
const tab = (page: Page, name: 'Active' | 'Archived', count: number) =>
  page.getByRole('radiogroup').getByText(`${name} ${count}`);

/** Waits until the app has started. Before that, files that are dropped go nowhere. */
async function openRender(page: Page): Promise<void> {
  await page.goto('/render');
  await expect(page.getByText('No pages yet')).toBeVisible();
}

/** Lets files fall into the window. */
const drop = (page: Page, files: Readonly<Record<string, string>>) =>
  page.evaluate((contents) => {
    const dataTransfer = new DataTransfer();
    for (const [name, text] of Object.entries(contents)) {
      dataTransfer.items.add(new File([text], name));
    }
    document.body.dispatchEvent(
      new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }),
    );
  }, files);

async function choose(page: Page, name: string | RegExp, action: string): Promise<void> {
  await row(page, name).click({ button: 'right' });
  await page.getByRole('menuitem', { name: action }).click();
}

async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((copied) => navigator.clipboard.writeText(copied), text);
  await page.getByRole('main').click({ position: { x: 700, y: 700 } });
  await page.keyboard.press('Control+v');
}

async function linkOf(page: Page, title: string): Promise<string> {
  await button(page, `Copy link of “${title}”`).click();
  await expect(dialog(page, 'Link copied')).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}

/** Somebody who has got a link, and has never signed in here. */
const openStranger = async (browser: Browser) => (await browser.newContext()).newPage();

test('dropped files are public at once, and strangers find nothing else there', async ({
  page,
  context,
  browser,
}) => {
  await openRender(page);
  await drop(page, {
    'kafka-ack.html': html('How Kafka ACK works'),
    'index.html': html('Đồng bộ dữ liệu 🎯'),
    'notes.txt': 'only for me',
  });
  await expect(row(page, 'How Kafka ACK works')).toContainText('/kafka-ack');
  await expect(row(page, 'Đồng bộ dữ liệu 🎯')).toContainText('/dong-bo-du-lieu');
  await expect(dialog(page, '1 file not added')).toContainText('Only .html files can be added');

  // In a tab of its own, which knows nothing of this one.
  const opening = context.waitForEvent('page');
  await row(page, 'How Kafka ACK works').getByRole('link').click();
  const opened = await opening;
  await expect(opened.getByRole('heading')).toHaveText('How Kafka ACK works');
  expect(await opened.evaluate(() => window.opener)).toBeNull();

  const link = await linkOf(page, 'How Kafka ACK works');
  expect(link).toBe(opened.url());
  const stranger = await openStranger(browser);
  await stranger.goto(link);
  await expect(stranger.getByRole('heading')).toHaveText('How Kafka ACK works');
  for (const path of ['/', '/render', '/index.html', '/api/v1/health', '/mcp', '/kafka-ac']) {
    const answer = await stranger.goto(new URL(path, link).href);
    expect(answer!.status(), path).toBe(404);
    await expect(stranger.locator('body')).toHaveText('There is no page at this address.');
  }
  await stranger.context().close();

  await page.reload();
  await expect(row(page, 'How Kafka ACK works')).toBeVisible();
});

test('new HTML takes the place of a page only when he says so', async ({ page, browser }) => {
  await openRender(page);
  await drop(page, { 'kafka.html': html('Kafka', 'first') });
  const link = await linkOf(page, 'Kafka');
  const taken = dialog(page, 'There is a page with this link');

  // Browsers add a number to the name of a file that was downloaded before.
  await drop(page, { 'kafka (1).html': html('Kafka again', 'second') });
  await expect(taken).toContainText('/kafka');
  await taken.getByRole('button', { name: 'Keep both' }).click();
  await expect(row(page, 'Kafka again')).toContainText('/kafka-2');

  await drop(page, { 'kafka.html': html('Another title', 'third') });
  await taken.getByRole('button', { name: 'Cancel' }).click();
  const stranger = await openStranger(browser);
  await stranger.goto(link);
  await expect(stranger.locator('body')).toHaveText('first');

  await drop(page, { 'kafka.html': html('Another title', 'third') });
  await taken.getByRole('button', { name: 'Replace' }).click();
  await expect(dialog(page, 'Replaced “Kafka”')).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(3);
  await stranger.reload();
  await expect(stranger.locator('body')).toHaveText('third');
  await stranger.context().close();
});

test('nothing that was dropped is lost, whatever happens in between', async ({ page, server }) => {
  await openRender(page);
  await drop(page, { 'kafka.html': html('Kafka'), 'redis.html': html('Redis') });
  await expect(page.getByRole('row')).toHaveCount(3);
  const taken = dialog(page, 'There is a page with this link');

  // The second question waits for the answer to the first.
  await drop(page, { 'kafka.html': html('New Kafka') });
  await drop(page, { 'redis.html': html('New Redis') });
  await expect(taken).toContainText('/kafka');
  await taken.getByRole('button', { name: 'Keep both' }).click();
  await expect(taken).toContainText('/redis');

  // Meanwhile, the page was deleted on another computer.
  await server.db.prepare("DELETE FROM render_pages WHERE link = 'redis'").run();
  await taken.getByRole('button', { name: 'Replace' }).click();
  const waiting = page.getByRole('list', { name: 'Not public yet' });
  await expect(waiting).toContainText('This page does not exist any more');
  await waiting.getByRole('button', { name: 'Try again' }).click();
  await expect(row(page, 'New Redis')).toContainText('/redis');
  await expect(row(page, 'New Kafka')).toContainText('/kafka-2');
});

test('a page gets another name and link, stays public in the archive, and is gone once it is deleted', async ({
  page,
  browser,
}) => {
  await openRender(page);
  await drop(page, { 'kafka.html': html('Kafka') });
  const earlier = await linkOf(page, 'Kafka');
  await page.getByRole('grid').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('F2');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Giải thích ACK 🎯');
  await page.keyboard.press('Enter');
  await drop(page, { 'redis.html': html('Redis') });
  await expect(row(page, 'Redis')).toBeVisible();
  await choose(page, 'Giải thích ACK 🎯', 'Change link…');
  const field = dialog(page, 'Change link').getByRole('textbox', { name: 'Link' });
  await field.fill('Redis');
  await expect(dialog(page, 'Change link')).toContainText('“Redis” has this link.');
  await field.fill('Giải thích ACK 🎯');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Giải thích ACK 🎯')).toContainText('/giai-thich-ack');
  const link = await linkOf(page, 'Giải thích ACK 🎯');
  const stranger = await openStranger(browser);
  expect((await stranger.goto(earlier))!.status()).toBe(404);

  await choose(page, 'Giải thích ACK 🎯', 'Archive');
  await expect(tab(page, 'Archived', 1)).toBeVisible();
  await expect(row(page, 'Giải thích ACK 🎯')).toHaveCount(0);
  expect((await stranger.goto(link))!.status()).toBe(200);
  await page.keyboard.press('/');
  await page.keyboard.type('giai thich');
  await expect(row(page, 'Giải thích ACK 🎯')).toContainText('Archived');
  await tab(page, 'Archived', 1).click();
  await page.reload();
  await expect(row(page, 'Giải thích ACK 🎯')).toBeVisible();

  await choose(page, 'Giải thích ACK 🎯', 'Delete…');
  await button(page, 'Delete').click();
  await expect(page.getByText('Nothing is archived')).toBeVisible();
  expect((await stranger.goto(link))!.status()).toBe(404);
  await stranger.context().close();
});

test('everything comes back from the download', async ({ page }) => {
  await openRender(page);
  await drop(page, { 'kafka.html': html('Kafka'), 'redis.html': html('Bộ nhớ đệm 🎯') });
  await choose(page, 'Kafka', 'Archive');
  await expect(tab(page, 'Archived', 1)).toBeVisible();
  await button(page, 'More').click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Download all pages' }).click();
  const archive = await (await downloading).path();

  await choose(page, 'Bộ nhớ đệm 🎯', 'Delete…');
  await button(page, 'Delete').click();
  await tab(page, 'Archived', 1).click();
  await choose(page, 'Kafka', 'Delete…');
  await button(page, 'Delete').click();
  await expect(tab(page, 'Archived', 0)).toBeVisible();

  await button(page, 'Add page').click();
  const choosing = page.waitForEvent('filechooser');
  await button(page, 'Choose files…').click();
  const { readFile } = await import('node:fs/promises');
  await (
    await choosing
  ).setFiles({
    name: 'render-pages.zip',
    mimeType: 'application/zip',
    buffer: await readFile(archive),
  });
  await expect(row(page, 'Bộ nhớ đệm 🎯')).toContainText('/redis');
  await tab(page, 'Archived', 1).click();
  await expect(row(page, 'Kafka')).toContainText('/kafka');
});

test.describe('what goes wrong', () => {
  test.use({ allowErrors: /ERR_INTERNET_DISCONNECTED|status of (401|403)|is not allowed|CORS/ });

  test('only a whole page is taken from the clipboard, and one that cannot be sent stays until it is', async ({
    page,
    context,
  }) => {
    await openRender(page);
    await paste(page, 'A note about <b>Kafka</b> that is only for me');
    await expect(dialog(page, 'That is no HTML page')).toBeVisible();
    await expect(page.getByText('No pages yet')).toBeVisible();
    await paste(page, `<!-- made by an AI -->\n${html('Pasted')}`);
    await expect(row(page, 'Pasted')).toContainText('/pasted');

    await context.setOffline(true);
    await drop(page, { 'kafka.html': html('Kafka') });
    const waiting = page.getByRole('list', { name: 'Not public yet' });
    await expect(waiting).toContainText('The server is not reachable');
    await context.setOffline(false);
    await waiting.getByRole('button', { name: 'Try again' }).click();
    await expect(row(page, 'Kafka')).toContainText('/kafka');
    await expect(waiting).toHaveCount(0);
  });

  test('a hostile page gets nothing of HaoStudy, even when the browser sends the session along', async ({
    page,
    context,
    server,
    baseURL,
  }) => {
    // On the website, both addresses belong to the same "site", so SameSite does not hold the cookie back.
    const [cookie] = await context.cookies(baseURL);
    expect(cookie!.name).toBe(cookieNameAt(baseURL!));
    await context.addCookies([{ ...cookie!, sameSite: 'None', secure: true }]);
    const attack = async (app: string) => {
      const attempts: Record<string, () => Promise<unknown>> = {
        read: async () =>
          (await fetch(`${app}/api/v1/render/pages`, { credentials: 'include' })).text(),
        change: async () =>
          (
            await fetch(`${app}/api/v1/settings`, {
              method: 'POST',
              mode: 'no-cors',
              credentials: 'include',
              body: '{"settings":{"preferences.theme":"light"}}',
            })
          ).text(),
        frame: async () => {
          const frame = document.createElement('iframe');
          frame.src = `${app}/render`;
          document.body.append(frame);
          await new Promise((resolve) => (frame.onload = resolve));
          return frame.contentDocument?.title ?? 'refused';
        },
      };
      const got: Record<string, unknown> = {};
      for (const [name, attempt] of Object.entries(attempts)) {
        got[name] = await attempt().catch(() => 'refused');
      }
      document.body.textContent = JSON.stringify(got);
    };
    await openRender(page);
    const script = `<script>(${attack.toString()})(${JSON.stringify(baseURL)})</script>`;
    await drop(page, { 'hostile.html': html('Hostile', script) });
    const link = await linkOf(page, 'Hostile');

    const hostile = await context.newPage();
    // The page does not hear what the server says, so the browser tells it.
    const network = await context.newCDPSession(hostile);
    await network.send('Network.enable');
    const requests = new Map<string, { path: string; hasSession: boolean; status: number }>();
    const note = (id: string, seen: object) =>
      requests.set(id, { path: '', hasSession: false, status: 0, ...requests.get(id), ...seen });
    network.on('Network.requestWillBeSent', ({ requestId, request }) =>
      note(requestId, { path: new URL(request.url).pathname }),
    );
    network.on('Network.requestWillBeSentExtraInfo', ({ requestId, headers }) =>
      note(requestId, { hasSession: (headers.Cookie ?? '').includes(cookie!.value) }),
    );
    network.on('Network.responseReceivedExtraInfo', ({ requestId, statusCode }) =>
      note(requestId, { status: statusCode }),
    );
    await hostile.goto(link);
    await expect(hostile.locator('body')).toHaveText(
      '{"read":"refused","change":"refused","frame":"refused"}',
    );
    expect([...requests.values()].filter(({ path }) => path.startsWith('/api/'))).toEqual([
      { path: '/api/v1/render/pages', hasSession: true, status: 403 },
      { path: '/api/v1/settings', hasSession: true, status: 403 },
    ]);
    expect(await server.request('GET', '/settings')).toEqual({ settings: {} });
  });
});

test('Render lies beside Main and Draft, and each of them keeps its place', async ({ page }) => {
  const current = () => page.getByRole('group', { name: 'Workspace' }).locator('[aria-current]');
  await visit(page, '/main/knowledge?peek=concept:cpt_redis');
  await page.keyboard.press('g');
  await page.keyboard.press('v');
  await expect(page).toHaveURL('/render');
  await expect(current()).toHaveText('Render');
  await tab(page, 'Archived', 0).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('g');
  await page.keyboard.press('v');
  await expect(page).toHaveURL('/main/knowledge?peek=concept:cpt_redis');
  await expect(sidebar(page)).toBeVisible();

  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).fill('render');
  await page.getByRole('option', { name: 'Go to Render' }).click();
  await expect(page).toHaveURL('/render#archived');
  await page.getByRole('link', { name: 'Draft' }).click();
  await expect(page).toHaveURL('/draft/knowledge');
  await page.getByRole('link', { name: 'Render' }).click();
  await expect(page.getByText('Nothing is archived')).toBeVisible();
});

test.describe('without a session', () => {
  test.use({ startWith: 'nothing', allowErrors: /status of 401/ });

  test('nobody sees the list before the password', async ({ page, server }) => {
    await page.goto('/render');
    await expect(page.getByRole('link', { name: 'Open HaoStudy and choose one' })).toBeVisible();
    await server.setPassword('correct horse battery');
    await page.reload();
    await page.getByRole('textbox', { name: 'Password' }).fill('correct horse battery');
    await page.keyboard.press('Enter');
    await expect(page.getByText('No pages yet')).toBeVisible();
  });
});
