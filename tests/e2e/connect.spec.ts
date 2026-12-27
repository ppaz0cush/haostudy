import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
} from '@modelcontextprotocol/client';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const PASSWORD = 'correct horse battery';
const AI = 'https://ai.example';
const WAY_BACK = `${AI}/callback`;

/** An AI on the internet opens a small window, and waits for what the last page in it says. */
const PAGES: Record<string, string> = {
  '/': '<title>AI</title><script>onmessage = ({ data }) => (document.title = data)</script>',
  '/callback': '<script>opener.postMessage(location.search, origin); close()</script>',
};

declare global {
  interface Window {
    child: Window;
  }
}

/** The program behind that website, which uses the library of the protocol's authors. */
function createAi(server: string) {
  const memory: Partial<{
    client: Awaited<ReturnType<OAuthClientProvider['clientInformation']>>;
    tokens: Awaited<ReturnType<OAuthClientProvider['tokens']>>;
    verifier: string;
    server: OAuthDiscoveryState;
    page: string;
  }> = {};
  const authProvider: OAuthClientProvider = {
    redirectUrl: WAY_BACK,
    clientMetadata: { client_name: 'Trợ lý 🧠', redirect_uris: [WAY_BACK] },
    clientInformation: () => memory.client,
    saveClientInformation: (client) => void (memory.client = client),
    tokens: () => memory.tokens,
    saveTokens: (tokens) => void (memory.tokens = tokens),
    codeVerifier: () => memory.verifier!,
    saveCodeVerifier: (verifier) => void (memory.verifier = verifier),
    // The library compares this with the server that the answer says it is from.
    discoveryState: () => memory.server,
    saveDiscoveryState: (found) => void (memory.server = found),
    redirectToAuthorization: (page) => void (memory.page = page.href),
  };
  const createTransport = () =>
    new StreamableHTTPClientTransport(new URL('/mcp', server), { authProvider });
  const createClient = () => new Client({ name: 'AI', version: '1' });
  return {
    /** The address of the page on which the user decides. */
    async askUser(): Promise<string> {
      await expect(createClient().connect(createTransport())).rejects.toThrow(UnauthorizedError);
      return memory.page!;
    },
    async search(answer: string, query: string): Promise<string> {
      await createTransport().finishAuth(new URLSearchParams(answer));
      const client = createClient();
      await client.connect(createTransport());
      const ask = async () =>
        (await client.callTool({ name: 'search', arguments: { query } })).structuredContent as {
          isIncomplete?: string;
        };
      let found = await ask();
      // The demo content is new, and the server says for how long the AI has to ask again.
      while (found.isIncomplete) found = await ask();
      await client.close();
      return JSON.stringify(found);
    },
  };
}

/** The small window that the AI opens. */
async function openWindow(page: Page, address: string): Promise<Page> {
  await page.goto(AI);
  const opened = page.waitForEvent('popup');
  await page.evaluate((url) => {
    window.child = window.open(url, '', 'popup,width=480,height=640')!;
  }, address);
  const small = await opened;
  await expect(small.getByLabel('Your HaoStudy password')).toBeFocused();
  // The browser says that it is closed when both cannot reach each other any more. The AI would give up then.
  expect(await page.evaluate(() => window.child.closed)).toBe(false);
  return small;
}

test.describe('an AI', () => {
  test.beforeEach(async ({ context, server }) => {
    await server.setPassword(PASSWORD);
    // Nobody has to be signed in.
    await context.clearCookies();
    await context.route(`${AI}/**`, (route) =>
      route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: PAGES[new URL(route.request().url()).pathname]!,
      }),
    );
  });

  test('is let in from its own small window, and reads', async ({ page, server }) => {
    const ai = createAi(server.url);
    const small = await openWindow(page, await ai.askUser());
    await expect(small.getByRole('heading')).toHaveText('Connect ai.example');
    await expect(small.getByText('It calls itself “Trợ lý 🧠”.')).toBeVisible();
    await expect(small.getByRole('radio', { name: /^Read only/ })).toBeChecked();

    await small.keyboard.type('something else');
    const connect = small.getByRole('button', { name: 'Connect', exact: true });
    await connect.click();
    await expect(small.getByRole('alert')).toHaveText('The password is not correct.');
    // It is selected, so that it can be typed again at once.
    await small.keyboard.type(PASSWORD);
    const closed = small.waitForEvent('close');
    await small.keyboard.press('Enter');
    await closed;

    await expect(page).toHaveTitle(/^\?code=/);
    expect(await ai.search(await page.title(), 'redis functions')).toContain('Redis Functions');
    const { results } = await server.db.prepare('SELECT name, permission FROM sessions').all();
    expect(results).toContainEqual({ name: 'Trợ lý 🧠', permission: 'read' });
  });

  test('is told when the user does not want to', async ({ page, server }) => {
    const small = await openWindow(page, await createAi(server.url).askUser());
    const closed = small.waitForEvent('close');
    await small.getByRole('button', { name: 'Cancel' }).click();
    await closed;
    await expect(page).toHaveTitle(/^\?error=access_denied&/);
    const { results } = await server.db.prepare("SELECT id FROM sessions WHERE kind = 'ai'").all();
    expect(results).toEqual([]);
  });

  test('on this computer is recognized by the address of its description', async ({
    page,
    server,
  }) => {
    const address = new URL(await createAi(server.url).askUser());
    address.searchParams.set('client_id', 'https://pages.example/copilot/cli.json');
    address.searchParams.set('redirect_uri', 'http://127.0.0.1:4567/callback');
    await page.goto(address.href);
    await expect(page.getByRole('heading')).toHaveText('Connect pages.example');
    await expect(page.getByText('pages.example/copilot/cli.json')).toBeVisible();
    await expect(page.getByText(/cannot check which program on this computer/)).toBeVisible();
  });

  test('is told nothing when its request was forged', async ({ page, server }) => {
    const forged = new URL(await createAi(server.url).askUser());
    forged.searchParams.set('redirect_uri', 'https://other.example/callback');
    await page.goto(forged.href);
    await expect(page.getByRole('main')).toContainText('Nothing was connected.');
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await expect(page.getByRole('link')).toHaveCount(0);
  });
});

test('the page for AIs explains itself when somebody opens it by hand', async ({
  page,
  baseURL,
}) => {
  await page.goto('/connect');
  await expect(page.getByText(`${baseURL}/mcp`)).toBeVisible();
  await page.getByRole('link', { name: 'Show what is connected' }).click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
});
