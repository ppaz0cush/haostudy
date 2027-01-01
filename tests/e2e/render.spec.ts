import type { Browser, Page } from '@playwright/test';
import { expect, sidebar, test, visit, workspaceButton, workspaceLink } from './fixtures';
import { cookieNameAt } from './server';
import { conceptWith, createElsewhere, DATES } from './stored';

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

async function makePublic(page: Page, title: string): Promise<void> {
  await choose(page, title, 'Make public');
  await expect(row(page, title)).toContainText('Public');
}

/** What he sees after a click that opens a tab. */
async function openedBy(page: Page, click: () => Promise<void>): Promise<Page> {
  const opening = page.context().waitForEvent('page');
  await click();
  const opened = await opening;
  await opened.waitForURL(/^http:\/\/render\.localhost/);
  return opened;
}

test('dropped files are private: only he opens them, until he makes them public', async ({
  page,
  browser,
}) => {
  await openRender(page);
  await drop(page, {
    'kafka-ack.html': html('How Kafka ACK works'),
    'index.html': html('Đồng bộ dữ liệu 🎯'),
    'notes.txt': 'only for me',
  });
  const ack = row(page, 'How Kafka ACK works');
  await expect(ack).toContainText('/kafka-ack');
  await expect(ack).toContainText('Private');
  await expect(row(page, 'Đồng bộ dữ liệu 🎯')).toContainText('/dong-bo-du-lieu');
  await expect(dialog(page, '1 file not added')).toContainText('Only .html files can be added');

  // In a tab of its own, which knows nothing of this one. Nothing in its address opens it for somebody else.
  const opened = await openedBy(page, () => ack.getByRole('link').click());
  await expect(opened.getByRole('heading')).toHaveText('How Kafka ACK works');
  await expect(opened).toHaveURL(/^http:\/\/render\.localhost:\d+\/kafka-ack$/);
  expect(await opened.evaluate(() => window.opener)).toBeNull();
  const link = opened.url();
  await opened.reload();
  await expect(opened.getByRole('heading')).toHaveText('How Kafka ACK works');
  await opened.close();

  await button(page, 'Copy link of “How Kafka ACK works”').click();
  await expect(dialog(page, 'Link copied')).toContainText('Only you can open it, in HaoStudy.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  const stranger = await openStranger(browser);
  const sees = async (path: string) => {
    const answer = await stranger.goto(new URL(path, link).href);
    return [answer!.status(), await stranger.locator('body').innerText()];
  };
  const nothing = [404, 'There is no page at this address.'];
  for (const path of ['/kafka-ack', '/', '/render', '/index.html', '/api/v1/health', '/mcp']) {
    expect(await sees(path), path).toEqual(nothing);
  }

  // Both at once.
  await page.getByRole('checkbox', { name: 'Select all' }).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Make public' }).click();
  await expect(dialog(page, '2 pages are public now')).toBeVisible();
  expect(await sees('/kafka-ack')).toEqual([200, 'How Kafka ACK works']);
  expect((await sees('/dong-bo-du-lieu'))[0]).toBe(200);
  await page.keyboard.press('Escape');
  await choose(page, 'Đồng bộ dữ liệu 🎯', 'Make private');
  await expect(row(page, 'Đồng bộ dữ liệu 🎯')).toContainText('Private');
  expect(await sees('/dong-bo-du-lieu')).toEqual(nothing);
  const access = page.getByRole('radiogroup', { name: 'Who can open them' });
  await access.getByText('Private').click();
  await expect(page.getByRole('row')).toHaveCount(2);
  await access.getByText('Public').click();
  await expect(ack).toBeVisible();

  await page.reload();
  await expect(ack).toContainText('Public');
  const again = await openedBy(page, () => ack.getByRole('link').click());
  await expect(again.getByRole('heading')).toHaveText('How Kafka ACK works');
  await stranger.context().close();
});

test('a link to a private page opens it from a text and from a note, with every button of the mouse', async ({
  page,
  server,
}) => {
  await openRender(page);
  await drop(page, { 'kafka.html': html('Kafka', '<h1 id="ack">Only mine</h1>') });
  const link = await linkOf(page, 'Kafka');
  const text = (words: string, styles = {}) => ({ type: 'text', text: words, styles });
  await createElsewhere(server, 'documents', {
    id: 'doc_cpt_mine',
    format: 'blocks',
    formatVersion: 1,
    plainText: '',
    ...DATES,
    blocks: JSON.stringify([
      {
        id: 'b_1',
        type: 'paragraph',
        props: {},
        children: [],
        content: [
          { type: 'link', href: `${link}#ack`, content: [text('My page')] },
          text(' and '),
          text('a note', { note: `See [it](${link})` }),
        ],
      },
    ]),
  });
  await createElsewhere(server, 'concepts', conceptWith('cpt_mine', 'Mine'));
  await visit(page, '/tech/concepts/cpt_mine');
  const inText = page.getByRole('link', { name: 'My page' });
  for (const mouse of ['left', 'middle'] as const) {
    const opened = await openedBy(page, () => inText.click({ button: mouse }));
    await expect(opened.getByRole('heading')).toHaveText('Only mine');
    await expect(opened).toHaveURL(`${link}#ack`);
    await opened.close();
  }
  await page.getByText('a note').hover();
  const inNote = page.getByRole('dialog', { name: 'Note on “a note”' });
  const opened = await openedBy(page, () => inNote.getByRole('link', { name: 'it' }).click());
  await expect(opened.getByRole('heading')).toHaveText('Only mine');
  // Whoever copies the link from there has the address of the page.
  await expect(inText).toHaveAttribute('href', `${link}#ack`);
});

test('new HTML takes the place of a page only when he says so', async ({ page, browser }) => {
  await openRender(page);
  await drop(page, { 'kafka.html': html('Kafka', 'first') });
  await makePublic(page, 'Kafka');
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
  const waiting = page.getByRole('list', { name: 'Not saved yet' });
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
  await makePublic(page, 'Kafka');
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
    const waiting = page.getByRole('list', { name: 'Not saved yet' });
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
    await makePublic(page, 'Hostile');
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

test.describe('a hostile page and a private one', () => {
  // It is refused, and the browser says so.
  test.use({ allowErrors: /status of 404|Blocked a frame|SecurityError|CORS|ERR_FAILED/ });

  test('it reads nothing of it, although this browser can open it', async ({ page, context }) => {
    /** Runs in the page. Returns everything that it gets of the other one, in every way that there is. */
    const attack = async (path: string) => {
      const until = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
      const read = (given: Window | null) => given?.document.body.innerText;
      const attempts: Record<string, () => Promise<unknown>> = {
        fetch: async () => (await fetch(path, { credentials: 'include' })).text(),
        cache: async () => (await fetch(path, { cache: 'force-cache' })).text(),
        request: async () => {
          const request = new XMLHttpRequest();
          request.open('GET', path, false);
          request.send();
          return request.responseText;
        },
        frame: async () => {
          const frame = document.body.appendChild(document.createElement('iframe'));
          frame.src = path;
          await until(700);
          return read(frame.contentWindow);
        },
        window: async () => {
          const opened = window.open(path);
          await until(1_200);
          return read(opened);
        },
      };
      const got: Record<string, unknown> = {};
      for (const [name, attempt] of Object.entries(attempts)) {
        got[name] = await attempt().catch((error: Error) => error.name);
      }
      return JSON.stringify(got);
    };
    await openRender(page);
    await drop(page, {
      'salary.html': html('Salary', 'SECRET'),
      'hostile.html': html('Hostile', '<p>public</p>'),
      'other.html': html('Other', '<p>private</p>'),
    });
    await makePublic(page, 'Hostile');
    const open = async (title: string) =>
      openedBy(page, () => row(page, title).getByRole('link').click());
    const secret = await open('Salary');
    await expect(secret.getByText('SECRET')).toBeVisible();

    for (const title of ['Hostile', 'Other']) {
      const hostile = await open(title);
      const got = await hostile.evaluate(attack, '/salary');
      expect(got, title).not.toContain('SECRET');
      expect(got, title).toMatch(/"window":"SecurityError"/);
    }
    // He did open it in the window that the page has opened: nobody but he can see that.
    await expect(context.pages().at(-1)!.getByText('SECRET')).toBeVisible();
    const cookies = await context.cookies(secret.url());
    expect(cookies.map(({ path, httpOnly }) => [path, httpOnly])).toEqual([['/salary', true]]);
  });

  test('a link to a page that is gone says so, and leads to the list', async ({ page }) => {
    await page.goto('/render#open=kafka');
    await expect(page.getByText('There is no page with this link any more')).toBeVisible();
    await page.getByRole('link', { name: 'See all pages' }).click();
    await expect(page.getByText('No pages yet')).toBeVisible();
  });
});

test('Render lies beside Tech and Life, and each of them keeps its place', async ({ page }) => {
  await visit(page, '/tech/folders/fol_everything?peek=concept:cpt_cache');
  await page.keyboard.press('g');
  await page.keyboard.press('v');
  await expect(page).toHaveURL('/render');
  await expect(workspaceButton(page)).toHaveText(/Render/);
  await tab(page, 'Archived', 0).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('g');
  await page.keyboard.press('v');
  await expect(page).toHaveURL('/tech/folders/fol_everything?peek=concept:cpt_cache');
  await expect(sidebar(page)).toBeVisible();

  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).fill('render');
  await page.getByRole('option', { name: 'Go to Render' }).click();
  await expect(page).toHaveURL('/render#archived');
  await (await workspaceLink(page, 'Life')).click();
  await expect(page).toHaveURL(/\/life/);
  await (await workspaceLink(page, 'Render')).click();
  await expect(page.getByText('Nothing is archived')).toBeVisible();
});

test.describe('without a session', () => {
  test.use({ startWith: 'nothing', allowErrors: /status of 401|Asked http:\/\/render\.localhost/ });

  test('nobody sees the list before the password', async ({ page, server }) => {
    await page.goto('/render');
    await expect(page.getByRole('link', { name: 'Open HaoStudy and choose one' })).toBeVisible();
    await server.setPassword('correct horse battery');
    await page.reload();
    await page.getByRole('textbox', { name: 'Password' }).fill('correct horse battery');
    await page.keyboard.press('Enter');
    await expect(page.getByText('No pages yet')).toBeVisible();

    // A link to a private page waits for the password as well.
    await drop(page, { 'kafka.html': html('Kafka') });
    await expect(row(page, 'Kafka')).toBeVisible();
    await page.context().clearCookies();
    await page.goto('about:blank');
    await page.goto('/render#open=kafka');
    await page.getByRole('textbox', { name: 'Password' }).fill('correct horse battery');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading')).toHaveText('Kafka');
    await expect(page).toHaveURL(/\/kafka$/);
  });
});
