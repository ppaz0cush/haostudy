import { env, exports } from 'cloudflare:workers';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_PATH, OPEN_TAB_PATH, type MessageFromTab, type MessageToTab } from '@/contract';
import { createApp } from '../app';
import { createSession } from '../auth/sessions';
import { TOOLS } from '../ai/tools';
import { createClient, createKey, signedInClient, type Client as Browser } from '../testing/client';
import { keepConnection, lookAtScreen } from './tabs';

type Question = Exclude<MessageToTab, { type: 'welcome' }>;
type Behavior = (question: Question) => MessageFromTab | null;

let browser: Browser;
let sockets: WebSocket[] = [];
beforeEach(async () => {
  browser = await signedInClient();
});
afterEach(async () => {
  vi.useRealTimers();
  sockets.forEach((socket) => socket.close());
  sockets = [];
  await vi.waitFor(() => expect(lookAtScreen()).rejects.toThrow('is not open'));
});

const connect = (ticket: string) =>
  exports.default.fetch(
    new Request(`http://localhost${API_PATH}${OPEN_TAB_PATH}/${ticket}`, {
      headers: { Upgrade: 'websocket' },
    }),
  );
const getTicket = async (from = browser) =>
  (await from.ask<{ ticket: string }>('POST', OPEN_TAB_PATH)).ticket;

/** Shows what it was asked to open. */
const awake: Behavior = ({ id, ...question }) =>
  question.type === 'ask'
    ? { type: 'ready', id }
    : { type: 'done', id, screen: { path: question.open?.path ?? '/' }, text: 'Bộ nhớ đệm 🧠' };

/**
 * A tab, and what it was asked. It does not come in through a request, because the runtime of these tests does not let requests wait for each
 * other. The scenarios (`tests/e2e/open-tab.spec.ts`) do that.
 */
async function openTab(usedAt: number, behavior: Behavior = awake) {
  const { 0: socket, 1: server } = new WebSocketPair();
  server.accept();
  keepConnection(server);
  sockets.push(socket);
  const asked: string[] = [];
  const welcome = new Promise<void>((resolve) => {
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data as string) as MessageToTab;
      if (message.type === 'welcome') return resolve();
      asked.push(message.type);
      const answer = behavior(message);
      if (answer && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(answer));
    });
  });
  socket.accept();
  socket.send(JSON.stringify({ type: 'here', usedAt }));
  await welcome;
  return { socket, asked };
}

describe('a tab', () => {
  it('connects once with a ticket, which only a browser gets that is signed in', async () => {
    const program = createClient({ key: await createKey(browser, 'Program') });
    for (const stranger of [createClient(), program]) {
      expect((await stranger.send('POST', OPEN_TAB_PATH)).ok).toBe(false);
    }
    const elsewhere = { Origin: 'http://evil.example' };
    expect((await browser.send('POST', OPEN_TAB_PATH, undefined, elsewhere)).status).toBe(403);

    const ticket = await getTicket();
    expect((await browser.send('GET', `${OPEN_TAB_PATH}/${ticket}`)).status).toBe(404);
    expect((await connect(ticket)).status).toBe(101);
    expect((await connect(ticket)).status).toBe(404);
    expect((await connect('undefined')).status).toBe(404);
  });

  it('is forgotten when it says something that nobody understands', async () => {
    const { socket } = await openTab(1);
    const closed = new Promise((resolve) => socket.addEventListener('close', resolve));
    socket.send('{"type":"done","id":"🧨"}');
    await closed;
    await expect(lookAtScreen()).rejects.toThrow('HaoStudy is not open in a browser');
  });
});

describe('a question goes to', () => {
  it('the tab that was used last, also when that changes', async () => {
    const first = await openTab(1000);
    const second = await openTab(2000);
    expect(await lookAtScreen({ path: '/boards' })).toMatchObject({
      screen: { path: '/boards' },
      text: 'Bộ nhớ đệm 🧠',
    });
    expect([first.asked, second.asked]).toEqual([[], ['ask', 'do']]);
    first.socket.send(JSON.stringify({ type: 'here', usedAt: 3000 }));
    await vi.waitFor(async () => {
      await lookAtScreen();
      expect(first.asked).toEqual(['ask', 'do']);
    });
  });

  it('another one when that one cannot answer, or is suspended', async () => {
    const other = await openTab(1000);
    const reason = 'HaoStudy was updated';
    const outdated = await openTab(3000, ({ id }) => ({ type: 'unable', id, reason }));
    await lookAtScreen();
    expect([outdated.asked, other.asked]).toEqual([['ask'], ['ask', 'do']]);
    other.socket.close();
    await vi.waitFor(() => expect(lookAtScreen()).rejects.toThrow(reason));

    const suspended = await openTab(4000, () => null);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const looking = expect(lookAtScreen()).rejects.toThrow('has suspended the tab');
    await vi.advanceTimersByTimeAsync(4000);
    await looking;
    // From now on, nobody waits for it.
    await expect(lookAtScreen()).rejects.toThrow(reason);
    expect(suspended.asked).toEqual(['ask']);
  });

  it('nobody else once a tab was told to do it, because it may have been done', async () => {
    const other = await openTab(1000);
    const closing: Behavior = (question) => {
      if (question.type === 'ask') return awake(question);
      sockets.at(-1)!.close();
      return null;
    };
    await openTab(2000, closing);
    await expect(lookAtScreen({ path: '/boards' })).rejects.toThrow('may have been opened');
    const busy = await openTab(3000, (question) =>
      question.type === 'ask' ? awake(question) : null,
    );
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const opening = expect(lookAtScreen({ path: '/boards' })).rejects.toThrow(
      'did not answer in time',
    );
    await vi.waitFor(() => expect(busy.asked).toEqual(['ask', 'do']));
    await vi.advanceTimersByTimeAsync(20_000);
    await opening;
    expect(other.asked).toEqual([]);
  });
});

describe('an AI', () => {
  const ask = async (ENVIRONMENT: 'local' | 'production') => {
    const { token } = await createSession(env.DB, 'key', 'Reader', 'read');
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
        fetch: async (input, init) =>
          createApp().fetch(new Request(input, init), { ...env, ENVIRONMENT }),
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    return client;
  };

  it('sees and opens pages on the user’s own computer, by any name of it', async () => {
    const client = await ask('local');
    const { tools } = await client.listTools();
    const names = tools.map(({ name }) => name);
    // The last one is only there in tests and in the copy of the app for development.
    expect(names).toEqual([...TOOLS.map(({ name }) => name), 'get_screen', 'navigate', 'draw']);
    const open = (path: string) => client.callTool({ name: 'navigate', arguments: { path } });
    expect(await open('/boards')).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining('HaoStudy is not open') }],
    });
    await openTab(1);
    const { content } = await open('http://localhost/concepts/cpt_1#đoạn');
    expect(content).toEqual([
      { type: 'text', text: '{"path":"/concepts/cpt_1#đoạn"}' },
      { type: 'text', text: 'Bộ nhớ đệm 🧠' },
    ]);
    // The tab knows which workspace it shows, so it gets the address as it is.
    expect(await open('http://localhost/main/concepts/cpt_1')).toMatchObject({
      content: [{ text: '{"path":"/main/concepts/cpt_1"}' }, {}],
    });
  });

  it('finds nothing of it on the website', async () => {
    const client = await ask('production');
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(TOOLS.map(({ name }) => name));
    const names = tools.map(({ name }) => name);
    expect(names).not.toContain('get_screen');
    expect(names).not.toContain('navigate');
    await openTab(1);
    await expect(client.callTool({ name: 'get_screen' })).rejects.toThrow('Unknown tool');

    const ticket = await getTicket();
    for (const [method, path] of [
      ['POST', OPEN_TAB_PATH],
      ['GET', `${OPEN_TAB_PATH}/${ticket}`],
    ]) {
      const request = new Request(`http://localhost${API_PATH}${path}`, {
        method: method!,
        headers: { Upgrade: 'websocket' },
      });
      const response = await createApp().fetch(request, { ...env, ENVIRONMENT: 'production' });
      expect(response.status).toBe(404);
    }
  });
});
