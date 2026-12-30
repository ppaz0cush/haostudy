import { execFileSync } from 'node:child_process';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Page } from '@playwright/test';
import { pageEditor } from './editors';
import { expect, node, openBoard, test, visit, waitUntilSaved } from './fixtures';
import { cookieNameAt, startTestServer, type TestServer } from './server.ts';

/** A real client, as AIs use it. */
async function connectAi(server: TestServer) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', server.url), {
      requestInit: { headers: { Authorization: `Bearer ${await server.createKey('read')}` } },
    }),
  );
  /** The object of the answer, and everything as text. */
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: args });
    const texts = content.map((part) => (part.type === 'text' ? part.text : ''));
    if (isError) throw new Error(texts.join('\n'));
    return { screen: JSON.parse(texts[0]!) as Record<string, unknown>, text: texts.join('\n') };
  };
  return { client, call };
}

/** Until the tab has connected, which it does in the background. */
const seesAt = async ({ call }: Awaited<ReturnType<typeof connectAi>>, path: string) =>
  expect
    .poll(() => call('get_screen').then(({ screen }) => screen.path, String), { timeout: 15_000 })
    .toBe(path);

test('an AI sees what was typed a moment ago, and opens pages', async ({ page, server }) => {
  await visit(page, '/concepts/cpt_redis-functions');
  const ai = await connectAi(server);
  await seesAt(ai, '/main/concepts/cpt_redis-functions');
  const { call } = ai;
  await pageEditor(page).click();
  await page.keyboard.type('Bộ nhớ đệm 🧠 prefers functions. ');
  const { screen, text } = await call('get_screen');
  expect(screen).toMatchObject({
    title: expect.stringContaining('Redis Functions'),
    theme: 'dark',
    size: { width: 1440, height: 900 },
    openDrawing: null,
  });
  expect(text).toContain('Bộ nhớ đệm 🧠 prefers functions.');
  expect(text).toContain('Title: ');
  await expect(pageEditor(page)).toBeFocused();

  // The user goes to the AI in the middle of a sentence, which must survive when the page changes.
  await page.getByLabel('Description').fill('Typed, but not confirmed');
  await page.evaluate(() => (document.hasFocus = () => false));
  const table = await call('navigate', { path: `${server.url}/questions` });
  expect(table.screen.path).toBe('/main/questions');
  expect(table.text).toMatch(/^.*\| Redis \|.*$/m);
  // What the AI has read there, it can open.
  await call('navigate', { path: '/main/questions/qst_redis-05?peek=concept:cpt_redis' });
  await expect(page).toHaveURL('/main/questions/qst_redis-05?peek=concept:cpt_redis');
  await call('navigate', { path: `${server.url}/main/questions` });
  await expect(page).toHaveURL('/main/questions');
  await call('navigate', { id: 'qst_redis-05', view: 'graph' });
  await expect(node(page, 'race-condition')).toBeVisible();
  const beside = await call('navigate', { id: 'cpt_redis', view: 'side_panel' });
  expect(beside.text).toContain('=== Side panel ===');
  await expect(page.getByRole('complementary', { name: 'Concept' })).toBeVisible();
  await expect(node(page, 'race-condition')).toBeVisible();
  for (const path of ['//evil.example/knowledge', 'https://evil.example/boards', '/api/v1', '']) {
    await expect(call('navigate', { path })).rejects.toThrow('not a page of the app');
  }
  await expect(call('navigate', { id: 'cpt_nothing' })).rejects.toThrow('with the id "cpt_no');
  await expect(call('navigate')).rejects.toThrow('either an id or a path');
  await call('navigate', { id: 'cpt_redis-functions' });
  await expect(page.getByLabel('Description')).toHaveValue('Typed, but not confirmed');
  await waitUntilSaved(page);
});

test('an AI opens nothing of the other workspace, whose things do not exist in this one', async ({
  page,
  server,
}) => {
  await visit(page, '/draft/knowledge');
  const ai = await connectAi(server);
  await seesAt(ai, '/draft/knowledge');
  await ai.call('navigate', { path: '/boards' });
  await expect(page).toHaveURL('/draft/boards');
  await ai.call('navigate', { path: `${server.url}/draft/trash` });
  await expect(page).toHaveURL('/draft/trash');
  for (const path of ['/main/boards', `${server.url}/main/boards`, `${server.url}/boards`]) {
    await expect(ai.call('navigate', { path })).rejects.toThrow(
      'not one of the workspace that is open: draft',
    );
  }
  await expect(page).toHaveURL('/draft/trash');
});

test('an AI knows what is selected on a board, and opens what it has just created', async ({
  page,
  server,
}) => {
  await openBoard(page, 'redis-overview');
  const ai = await connectAi(server);
  await seesAt(ai, '/main/boards/brd_redis-overview');
  await node(page, 'redis').click();
  expect((await ai.call('get_screen')).screen.selectedNodes).toEqual([expect.any(String)]);
  const { id } = await server.request<{ id: string }>('POST', '/concepts', {
    title: 'Written by a program',
  });
  expect((await ai.call('navigate', { id })).text).toContain('Title: Written by a program');
  await expect(page).toHaveURL(new RegExp(`/concepts/${id}$`));
});

test('nothing is opened while the user is writing', async ({ page, server }) => {
  await visit(page, '/questions/qst_redis-05');
  const ai = await connectAi(server);
  await seesAt(ai, '/main/questions/qst_redis-05');
  await page.getByRole('button', { name: /Reveal answer/ }).click();
  const title = page.getByLabel('Question', { exact: true });
  for (const field of [title, page.locator('.bn-editor')]) {
    await field.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Before');
    await expect(ai.call('navigate', { path: '/boards' })).rejects.toThrow('The user is writing');
    await page.keyboard.type(' and after 1');
    await expect(field).toBeFocused();
    await expect(page).toHaveURL(/\/questions\/qst_redis-05$/);
  }
  await expect(title).toHaveValue(/ Before and after 1$/);
  await expect(page.locator('.bn-editor')).toContainText(' Before and after 1');
  await title.press('Enter');
  await ai.call('navigate', { path: '/boards' });
  await expect(page).toHaveURL(/\/boards$/);
});

test.describe('while a drawing is open', () => {
  // Chrome reports an event listener inside of Excalidraw that it does not allow.
  test.use({ allowErrors: /unload is not allowed/ });
  test('an AI knows which one, and nothing else is opened', async ({ page, server }) => {
    await visit(page, '/concepts/cpt_redis-functions');
    const ai = await connectAi(server);
    await seesAt(ai, '/main/concepts/cpt_redis-functions');
    await pageEditor(page).click();
    await page.keyboard.type('/whiteboard');
    await expect(page.getByRole('option', { name: /Drawing/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Drawing', exact: true })).toBeVisible();
    const { screen, text } = await ai.call('get_screen');
    expect(screen.openDrawing).toEqual(expect.any(String));
    expect(text).toContain('=== Open on top ===');
    // Also when he looks at the answer of the AI in another window at the moment.
    await page.evaluate(() => (document.hasFocus = () => false));
    await expect(ai.call('navigate', { path: '/boards' })).rejects.toThrow('The user is drawing');
    await expect(page.getByRole('dialog', { name: 'Drawing', exact: true })).toBeVisible();
  });
});

test('the tab that was used last answers, and the other one when that is closed', async ({
  page,
  context,
  server,
}) => {
  const ai = await connectAi(server);
  await expect(ai.call('get_screen')).rejects.toThrow('HaoStudy is not open in a browser');
  await visit(page, '/knowledge');
  await seesAt(ai, '/main/knowledge');
  const second = await context.newPage();
  await visit(second, '/boards');
  await seesAt(ai, '/main/boards');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await seesAt(ai, '/main/knowledge');
  await page.close();
  expect((await ai.call('get_screen')).screen.path).toBe('/main/boards');
  await second.close();
  await expect(ai.call('get_screen')).rejects.toThrow('HaoStudy is not open in a browser');
});

test('a page from before an update leaves the answer to another one', async ({
  page,
  context,
  server,
}) => {
  const ai = await connectAi(server);
  await visit(page, '/knowledge');
  await seesAt(ai, '/main/knowledge');
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 409,
      json: { error: { code: 'outdated_app', message: 'HaoStudy was updated' } },
    }),
  );
  await expect(ai.call('get_screen')).rejects.toThrow('Ask the user to reload its page');
  const reloaded = await context.newPage();
  await visit(reloaded, '/boards');
  // The page from before the update is the one that the user looked at last.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await seesAt(ai, '/main/boards');
});

test('an AI that looks at the screen never sees a password', async ({ page, server }) => {
  const ai = await connectAi(server);
  await visit(page, '/settings/account');
  await seesAt(ai, '/main/settings/account');
  await page.getByRole('button', { name: 'Change password…' }).click();
  await page.getByLabel('Current password').fill('open sesame');
  for (const action of ['Show password', 'Hide password']) {
    const { text } = await ai.call('get_screen');
    expect(text).toContain('Change the password');
    expect(text).not.toContain('sesame');
    await page.getByRole('button', { name: action }).first().click();
  }
});

test.describe('when the connection breaks', () => {
  test('the tab connects again without a word', async ({ page, server }) => {
    let connections = 0;
    let end = () => {};
    await page.routeWebSocket(/\/open-tab\//, (socket) => {
      connections++;
      socket.connectToServer();
      end = () => void socket.close();
    });
    const ai = await connectAi(server);
    await visit(page, '/boards');
    await seesAt(ai, '/main/boards');
    end();
    await expect.poll(() => connections, { timeout: 10_000 }).toBe(2);
    await seesAt(ai, '/main/boards');
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('coming back to the tab finds out that nobody hears it any more', async ({
    page,
    server,
  }) => {
    let connections = 0;
    let isAsleep = false;
    await page.routeWebSocket(/\/open-tab\//, (socket) => {
      connections++;
      const isLost = () => isAsleep && connections === 1;
      const behind = socket.connectToServer();
      socket.onMessage((message) => isLost() || behind.send(message));
      behind.onMessage((message) => isLost() || socket.send(message));
    });
    const ai = await connectAi(server);
    await visit(page, '/boards');
    await seesAt(ai, '/main/boards');
    isAsleep = true;
    await expect(ai.call('get_screen')).rejects.toThrow('has suspended the tab');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => connections, { timeout: 15_000 }).toBe(2);
    await seesAt(ai, '/main/boards');
  });
});

test('the website has none of it, and its tab does not even try', async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const folder = testInfo.outputPath('website');
  execFileSync('npx', ['vite', 'build', '--outDir', folder, '--logLevel', 'error']);
  const server = await startTestServer('demo', folder);
  try {
    const value = await server.reset();
    const context = await browser.newContext();
    await context.addCookies([{ name: cookieNameAt(server.url), value, url: server.url }]);
    const page: Page = await context.newPage();
    const asked: string[] = [];
    page.on('request', (request) => asked.push(request.url()));
    page.on('websocket', (socket) => asked.push(socket.url()));
    await page.goto(`${server.url}/boards`);
    await expect(page.getByRole('main').getByRole('link').first()).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(3000);
    expect(asked.some((url) => url.includes('/api/v1/'))).toBe(true);
    expect(asked.filter((url) => url.includes('open-tab') || url.startsWith('ws'))).toEqual([]);

    const { client, call } = await connectAi(server);
    const names = (await client.listTools()).tools.map(({ name }) => name);
    expect(names).toContain('get_overview');
    expect(names).not.toContain('get_screen');
    expect(names).not.toContain('navigate');
    await expect(call('get_screen')).rejects.toThrow('Unknown tool');
    await context.close();
  } finally {
    await server.stop();
  }
});
