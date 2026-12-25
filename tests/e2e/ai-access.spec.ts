import { createConnection } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Page } from '@playwright/test';
import { expect, node, test, waitUntilSaved } from './fixtures';

test.use({ withMcp: true });

type Content = { type: string; text?: string; mimeType?: string }[];

async function switchOn(page: Page): Promise<string> {
  await page.goto('/settings/ai');
  await page.getByRole('switch', { name: 'Allow AI access' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ready' })).toBeVisible();
  return currentKey(page);
}

const currentKey = (page: Page): Promise<string> =>
  page.evaluate(
    () =>
      (JSON.parse(localStorage.getItem('haostudy:ai-access')!) as { state: { token: string } })
        .state.token,
  );

/** A real client, as an AI assistant uses it. */
async function connectClient(baseURL: string, key?: string) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', baseURL), {
      requestInit: { headers: key ? { Authorization: `Bearer ${key}` } : {} },
    }),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const content: Content = result.content;
    const text = content.map((part) => part.text ?? '').join('\n');
    if (result.isError) throw new Error(text);
    return { content, text, json: JSON.parse(content[0]?.text ?? 'null') };
  };
  return { client, call };
}

test.describe('AI access', () => {
  test('an assistant reads knowledge, answers, files and settings', async ({ page, baseURL }) => {
    const key = await switchOn(page);
    const { client, call } = await connectClient(baseURL!, key);
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(5);
    // Assistants may ask the user before each call of a tool that changes something.
    expect(tools.filter(({ annotations }) => !annotations?.readOnlyHint)).toEqual([]);

    const overview = await call('get_overview');
    expect(overview.json.counts.concepts).toBeGreaterThan(500);
    expect(overview.json.topics[0]).toMatchObject({ id: 'top_redis', name: 'Redis' });

    const concept = await call('get_record', { id: 'cpt_redis-cluster' });
    expect(concept.json.connections.length).toBeGreaterThan(0);
    expect(concept.text).toContain('## ');
    const question = await call('get_record', { id: 'qst_redis-05' });
    expect(question.json.concepts).toHaveLength(3);
    expect(question.content).toHaveLength(2);
    const board = await call('get_record', { id: 'brd_redis-overview' });
    expect(board.json.nodes[0]).toHaveProperty('x');

    const [file] = (await call('list_records', { collection: 'attachments' })).json.records;
    expect((await call('get_attachment', { id: file.id })).text).toContain('<svg');
    const graph = await call('get_graph', { id: 'qst_redis-05' });
    expect(graph.json.concepts).toHaveLength(3);
    const { preferences, version } = (await call('get_settings')).json;
    expect(preferences.theme).toBe('dark');
    expect(version.commit).toMatch(/^[0-9a-f]{7,}/);
    await expect(call('get_record', { id: 'cpt_nothing' })).rejects.toThrow('nothing with the id');
    await expect(call('list_records', { collection: 'secrets' })).rejects.toThrow();
    await client.close();
  });

  test('an assistant sees what was typed a moment ago, and opens pages', async ({
    page,
    baseURL,
  }) => {
    const key = await switchOn(page);
    const { client, call } = await connectClient(baseURL!, key);
    await call('navigate', { id: 'cpt_redis-functions' });
    await expect(page).toHaveURL(/\/concepts\/cpt_redis-functions/);
    await page.locator('.bn-editor').click();
    await page.keyboard.type('Quokkas prefer functions. ');
    await expect
      .poll(async () => (await call('search', { query: 'quokkas functions' })).json.results)
      .toMatchObject([{ id: 'cpt_redis-functions', excerpt: expect.stringContaining('Quokkas') }]);
    // Reading everything must not disturb the open editor.
    await expect(page.locator('.bn-editor')).toBeFocused();

    const screen = await call('get_screen');
    expect(screen.json).toMatchObject({ path: '/concepts/cpt_redis-functions', theme: 'dark' });
    expect(screen.text).toContain('Quokkas prefer functions');
    expect(screen.text).toContain('Title: ');

    // The user goes to the terminal in the middle of a sentence, which must survive when the page changes.
    await page.getByLabel('Description').fill('Typed, but not confirmed');
    await page.evaluate(() => (document.hasFocus = () => false));
    const table = await call('navigate', { path: '/questions' });
    expect(table.text).toMatch(/^.*\| Redis \|.*$/m);
    await call('navigate', { id: 'qst_redis-05', view: 'graph' });
    await expect(node(page, 'race-condition')).toBeVisible();
    await call('navigate', { id: 'cpt_redis', view: 'side_panel' });
    await expect(page.getByRole('complementary', { name: 'Concept' })).toBeVisible();
    await expect(node(page, 'race-condition')).toBeVisible();
    await expect(call('navigate', { path: '//evil.example/knowledge' })).rejects.toThrow(
      'not a page of the app',
    );
    await call('navigate', { id: 'cpt_redis-functions' });
    await expect(page.getByLabel('Description')).toHaveValue('Typed, but not confirmed');
    await waitUntilSaved(page);
    await client.close();
  });

  test('an assistant reads what a program has written a moment ago', async ({
    page,
    server,
    baseURL,
  }) => {
    const { client, call } = await connectClient(baseURL!, await switchOn(page));
    const { id } = await server.request<{ id: string }>('POST', '/concepts', {
      title: 'Written by a program',
      document: { markdown: 'With `code`.' },
    });
    const concept = await call('get_record', { id });
    expect(concept.json).toMatchObject({
      title: 'Written by a program',
      document: { isComplete: true },
    });
    expect(concept.text).toContain('With `code`.');
    await client.close();
  });

  test('a page from before an update leaves the answer to another one', async ({
    page,
    context,
    baseURL,
  }) => {
    const { client, call } = await connectClient(baseURL!, await switchOn(page));
    await page.route('**/api/v1/**', (route) =>
      route.fulfill({
        status: 409,
        json: { error: { code: 'outdated_app', message: 'HaoStudy was updated' } },
      }),
    );
    await expect(call('get_overview')).rejects.toThrow('Ask the user to reload its page');
    await expect(page.getByRole('dialog', { name: 'HaoStudy was updated' })).toBeVisible();

    const reloaded = await context.newPage();
    await reloaded.goto('/boards');
    await expect(reloaded.getByRole('main').getByRole('link').first()).toBeVisible();
    // The page from before the update is the one that the user looked at last.
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect
      .poll(async () => call('get_screen').then(({ json }) => json, String))
      .toMatchObject({ path: '/boards' });
    await client.close();
  });

  test('nothing is opened while the user is writing', async ({ page, baseURL }) => {
    const { client, call } = await connectClient(baseURL!, await switchOn(page));
    await call('navigate', { id: 'qst_redis-05' });
    const title = page.getByLabel('Question', { exact: true });
    await page.getByRole('button', { name: /Reveal answer/ }).click();
    for (const field of [title, page.locator('.bn-editor')]) {
      await field.click();
      await page.keyboard.press('Control+End');
      await page.keyboard.type(' Before');
      await expect(call('navigate', { path: '/boards' })).rejects.toThrow('The user is writing');
      await page.keyboard.type(' and after 1');
      await expect(field).toBeFocused();
      await expect(page).toHaveURL(/\/questions\/qst_redis-05$/);
    }
    await expect(title).toHaveValue(/ Before and after 1$/);
    await expect(page.locator('.bn-editor')).toContainText(' Before and after 1');

    await title.press('Enter');
    await call('navigate', { path: '/boards' });
    await expect(page).toHaveURL(/\/boards$/);
    await client.close();
  });

  test('the settings say so when the server does not offer it', async ({ page }) => {
    // As when one of the packages for it is missing.
    let isMissing = true;
    await page.routeWebSocket(/\/mcp\/tab/, (socket) => {
      if (isMissing) void socket.close();
      else socket.connectToServer();
    });
    await page.goto('/settings/ai');
    await page.getByRole('switch', { name: 'Allow AI access' }).click();
    const main = page.getByRole('main');
    await expect(main.getByRole('status')).toHaveText('Not available');
    await expect(main).toContainText('Start HaoStudy again');
    isMissing = false;
    await expect(main.getByRole('status')).toHaveText('Ready');
    await expect(main).not.toContainText('Start HaoStudy again');
  });

  test('works when the clock of the browser is ahead of the server', async ({ page, baseURL }) => {
    await page.addInitScript(() => {
      const now = Date.now;
      Date.now = () => now() + 60_000;
    });
    const { call } = await connectClient(baseURL!, await switchOn(page));
    expect((await call('get_overview')).json.counts.boards).toBe(20);
  });

  test('only the current key works, and it is never given away', async ({
    page,
    context,
    baseURL,
  }) => {
    const none = await connectClient(baseURL!);
    await expect(none.call('get_overview')).rejects.toThrow('access key is missing');

    const key = await switchOn(page);
    const wrong = await connectClient(baseURL!, 'x'.repeat(48));
    await expect(wrong.call('get_overview')).rejects.toThrow('not reachable');

    const { call } = await connectClient(baseURL!, key);
    for (const tool of ['get_settings', 'get_screen']) {
      const { text } = await call(tool);
      expect(text).not.toContain(key.slice(0, 12));
    }
    expect((await call('get_screen')).text).not.toContain(key.slice(0, 4));

    // Another tab must not go on answering the old key.
    const second = await context.newPage();
    await second.goto('/knowledge');
    await expect(second.getByRole('grid')).toBeVisible();
    await second.bringToFront();
    await page.getByRole('button', { name: 'New key' }).click();
    await page.getByRole('button', { name: 'Create new key' }).click();
    await expect.poll(() => currentKey(page)).not.toBe(key);
    await expect.poll(() => call('get_overview').catch(String)).toContain('not reachable');
    const renewed = await connectClient(baseURL!, await currentKey(page));
    await expect.poll(() => renewed.call('get_overview').catch(String)).toHaveProperty('json');

    await page.getByRole('switch', { name: 'Allow AI access' }).click();
    await expect.poll(() => renewed.call('get_overview').catch(String)).toContain('not reachable');
  });

  test('an assistant that looks at the screen never sees a password', async ({ page, baseURL }) => {
    const { call } = await connectClient(baseURL!, await switchOn(page));
    await page.goto('/settings/account');
    await page.getByRole('button', { name: 'Change password…' }).click();
    await page.getByLabel('Current password').fill('open sesame');
    for (const action of ['Show password', 'Hide password']) {
      const screen = (await call('get_screen')).text;
      expect(screen).toContain('Change the password');
      expect(screen).not.toContain('sesame');
      await page.getByRole('button', { name: action }).first().click();
    }
  });

  test('other websites are turned away, and the server survives nonsense', async ({
    request,
    baseURL,
  }) => {
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
    const evil = await request.post('/mcp', {
      data: ping,
      headers: { Origin: 'https://evil.example' },
    });
    expect(evil.status()).toBe(403);
    expect((await request.get('/mcp')).status()).toBe(405);
    expect((await request.get('/.well-known/oauth-protected-resource')).status()).toBe(404);
    // Addresses that cannot be parsed once stopped the server.
    const { hostname, port } = new URL(baseURL!);
    for (const path of ['//', '/mcp/tab', '/anything']) {
      const socket = createConnection(Number(port), hostname);
      socket.write(
        `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
      );
      await new Promise((resolve) => socket.once('close', resolve).resume());
    }
    expect((await request.get('/knowledge')).status()).toBe(200);
  });
});
