import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket as WebSocketClient, type WebSocket } from 'ws';
import { createLogger, createServer, type Plugin } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import {
  TOOLS_VERSION,
  type ServerMessage,
  type TabMessage,
} from '../src/features/ai-access/tools.ts';
import { mayCall, mayConnectTab, tokenOf } from './access.ts';
import { mcpPlugin } from './plugin.ts';
import { createTabs } from './tabs.ts';

const KEY = 'a'.repeat(48);
const OTHER_KEY = 'b'.repeat(48);

/** A browser tab as the server sees it. `answer` null means that it is suspended, `unable` why it cannot answer. */
function openTab(
  tabs: ReturnType<typeof createTabs>,
  options: {
    token?: string;
    focusedAt?: number;
    answer?: string | null;
    unable?: string;
    version?: string;
  } = {},
) {
  const { token = KEY, focusedAt = 0, answer = 'ok', unable, version = TOOLS_VERSION } = options;
  const received: ServerMessage[] = [];
  const socket = new EventEmitter() as EventEmitter & { closed: boolean };
  const say = (message: TabMessage) => socket.emit('message', JSON.stringify(message));
  const close = () => {
    socket.closed = true;
    socket.emit('close');
  };
  Object.assign(socket, {
    closed: false,
    close,
    send: (text: string) => {
      const message = JSON.parse(text) as ServerMessage;
      received.push(message);
      if (message.type === 'welcome' || answer === null) return;
      const { id } = message;
      queueMicrotask(() =>
        message.type === 'call'
          ? say(unable ? { type: 'unable', id, reason: unable } : { type: 'ready', id })
          : say({ type: 'done', id, content: [{ type: 'text', text: answer }] }),
      );
    },
  });
  tabs.connect(socket as unknown as WebSocket);
  say({ type: 'hello', token, focusedAt, version });
  const calls = () => received.filter(({ type }) => type === 'call');
  return { socket, say, close, received, calls };
}

const quick = () => createTabs({ hello: 20, start: 20, finish: 50 });
const textOf = async (result: Promise<unknown>) =>
  ((await result) as { text: string }[]).map(({ text }) => text);

describe('calls to open tabs', () => {
  it('only reach tabs with the same key', async () => {
    const tabs = quick();
    const mine = openTab(tabs, { answer: 'mine' });
    const other = openTab(tabs, { token: OTHER_KEY, focusedAt: 9, answer: 'other' });
    expect(await textOf(tabs.call(KEY, 'get_screen', {}))).toEqual(['mine']);
    expect(other.calls()).toEqual([]);
    mine.close();
    await expect(tabs.call(KEY, 'get_screen', {})).rejects.toThrow('not reachable');
    expect(other.calls()).toEqual([]);
  });

  it('go to the tab the user looked at last', async () => {
    const tabs = quick();
    const first = openTab(tabs, { focusedAt: 1, answer: 'first' });
    openTab(tabs, { focusedAt: 2, answer: 'second' });
    expect(await textOf(tabs.call(KEY, 'get_screen', {}))).toEqual(['second']);
    first.say({ type: 'focused', at: 3 });
    expect(await textOf(tabs.call(KEY, 'get_screen', {}))).toEqual(['first']);
  });

  it('try another tab when one is suspended or closes, and report it when none is left', async () => {
    const tabs = quick();
    const asleep = openTab(tabs, { focusedAt: 2, answer: null });
    const awake = openTab(tabs, { focusedAt: 1, answer: 'awake' });
    expect(await textOf(tabs.call(KEY, 'get_screen', {}))).toEqual(['awake']);
    awake.close();
    await expect(tabs.call(KEY, 'get_screen', {})).rejects.toThrow('suspended');
    const waiting = tabs.call(KEY, 'get_screen', {});
    asleep.close();
    await expect(waiting).rejects.toThrow('closed');
  });

  it('go to another tab when one cannot answer, and say what the user has to do about it', async () => {
    const tabs = quick();
    openTab(tabs, { focusedAt: 3, version: 'before the update' });
    const signedOut = openTab(tabs, { focusedAt: 2, unable: 'Ask the user to sign in.' });
    const working = openTab(tabs, { focusedAt: 1, answer: 'working' });
    expect(await textOf(tabs.call(KEY, 'get_screen', {}))).toEqual(['working']);
    expect(signedOut.received).not.toContainEqual(expect.objectContaining({ type: 'go' }));
    working.close();
    await expect(tabs.call(KEY, 'get_screen', {})).rejects.toThrow('reload its page');
    signedOut.say({ type: 'focused', at: 4 });
    await expect(tabs.call(KEY, 'get_screen', {})).rejects.toThrow('Ask the user to sign in.');
  });

  it('are not answered by a page from before pages had a version', async () => {
    const tabs = quick();
    const socket = Object.assign(new EventEmitter(), { send: vi.fn(), close: vi.fn() });
    tabs.connect(socket as unknown as WebSocket);
    socket.emit('message', JSON.stringify({ type: 'hello', token: KEY, focusedAt: 1 }));
    await expect(tabs.call(KEY, 'get_screen', {})).rejects.toThrow('reload its page');
  });

  it('are never repeated in another tab once one was told to go', async () => {
    const tabs = quick();
    const working = openTab(tabs, { focusedAt: 2, answer: null });
    const other = openTab(tabs, { focusedAt: 1 });
    const call = tabs.call(KEY, 'navigate', { path: '/boards' });
    working.say({ type: 'ready', id: 1 });
    expect(working.received).toContainEqual({ type: 'go', id: 1 });
    working.close();
    await expect(call).rejects.toThrow('may have been carried out');
    expect(other.calls()).toEqual([]);
  });

  it('are not carried out by a tab that wakes up too late', async () => {
    const tabs = quick();
    const asleep = openTab(tabs, { answer: null });
    await expect(tabs.call(KEY, 'navigate', { path: '/boards' })).rejects.toThrow('suspended');
    asleep.say({ type: 'ready', id: 1 });
    expect(asleep.calls()).toHaveLength(1);
    expect(asleep.received).not.toContainEqual({ type: 'go', id: 1 });
  });

  it('cannot be answered by a tab that was not asked', async () => {
    const tabs = quick();
    openTab(tabs, { focusedAt: 2, answer: null });
    const intruder = openTab(tabs, { token: OTHER_KEY });
    const call = tabs.call(KEY, 'get_screen', {});
    for (let id = 0; id < 5; id++) intruder.say({ type: 'done', id, content: [] });
    await expect(call).rejects.toThrow('suspended');
  });

  it('survive messages that make no sense', async () => {
    const tabs = quick();
    for (const nonsense of ['', 'null', '7', '{}', '{"type":"hello"}', '{"type":"done","id":1}']) {
      const { socket } = openTab(tabs, { answer: null });
      socket.emit('message', nonsense);
      expect(socket.closed).toBe(true);
    }
    openTab(tabs, { answer: 'fine' });
    expect(await textOf(tabs.call(KEY, 'get_screen', {}))).toEqual(['fine']);
  });

  it('are not possible for connections that do not introduce themselves', async () => {
    const tabs = quick();
    expect(openTab(tabs, { token: 'short' }).socket.closed).toBe(true);
    await expect(tabs.call('short', 'get_screen', {})).rejects.toThrow('not reachable');
  });
});

describe('the server', () => {
  it('keeps its connections to itself, also when something else answers all of them', async () => {
    // As the plugin that runs our server in the runtime of Cloudflare does.
    const answersAll: Plugin = {
      name: 'answers-all',
      configureServer: ({ httpServer }) =>
        void httpServer!.on('upgrade', (_, socket) => socket.end('HTTP/1.1 418 Teapot\r\n\r\n')),
    };
    const server = await createServer({
      configFile: false,
      logLevel: 'silent',
      plugins: [mcpPlugin(), answersAll],
      server: { host: '127.0.0.1', port: 0, ws: false },
    });
    await server.listen();
    const { port } = server.httpServer!.address() as AddressInfo;
    const connect = (path: string) =>
      new Promise((resolve) => {
        const socket = new WebSocketClient(`ws://127.0.0.1:${port}${path}`, {
          origin: `http://127.0.0.1:${port}`,
        });
        socket.on('error', ({ message }) => resolve(message));
        socket.on('open', () => socket.ping());
        socket.on('pong', () => {
          resolve('connected');
          socket.terminate();
        });
      });
    expect(await connect('/mcp/tab')).toBe('connected');
    expect(await connect('/somewhere/else')).toContain('418');
    await server.close();
  });

  it('starts without AI access when a package is broken or missing', async () => {
    vi.doMock('ws', () => {
      throw new Error('Cannot find package');
    });
    const warn = vi.fn();
    const server = await createServer({
      configFile: false,
      customLogger: { ...createLogger('silent'), warn },
      plugins: [mcpPlugin()],
      server: { port: 0, ws: false },
    });
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('without AI access'));
    await server.close();
  });
});

describe('who may talk to the server', () => {
  const request = (headers: object, remoteAddress = '127.0.0.1') =>
    ({ headers, socket: { remoteAddress, localPort: 5180 } }) as unknown as IncomingMessage;
  const host = 'localhost:5180';

  it('lets programs on this computer and the app itself in', () => {
    expect(mayCall(request({ host }))).toBe(true);
    expect(mayCall(request({ host: '[::1]:5180' }, '::1'))).toBe(true);
    expect(mayConnectTab(request({ host, origin: `http://${host}` }))).toBe(true);
  });

  it('keeps other websites, other computers and disguised names out', () => {
    for (const origin of ['https://evil.example', 'http://localhost:3000', 'null']) {
      expect(mayCall(request({ host, origin }))).toBe(false);
      expect(mayConnectTab(request({ host, origin }))).toBe(false);
    }
    expect(mayConnectTab(request({ host }))).toBe(false);
    expect(mayCall(request({ host }, '192.168.1.20'))).toBe(false);
    for (const name of ['evil.example:5180', 'localhost.evil.example:5180', 'localhost:80', '']) {
      expect(mayCall(request({ host: name }))).toBe(false);
    }
  });

  it('reads the key from the header', () => {
    expect(tokenOf(`Bearer ${KEY}`)).toBe(KEY);
    expect(tokenOf(null)).toBe('');
    expect(tokenOf('Basic abc')).toBe('');
  });
});
