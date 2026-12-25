import type { WebSocket } from 'ws';
import {
  PAGE_IS_OUTDATED,
  TOOLS_VERSION,
  type ServerMessage,
  type TabMessage,
  type ToolContent,
  type ToolName,
} from '../src/features/ai-access/tools.ts';

interface Tab {
  socket: WebSocket;
  token: string;
  focusedAt: number;
  isOutdated: boolean;
}

interface Call {
  tab: Tab;
  onReady: () => void;
  onUnable: (reason: string) => void;
  resolve: (content: ToolContent[]) => void;
  /** The tab answered that it did not work. */
  reject: (error: Error) => void;
  /** The tab will not answer any more. */
  giveUp: (reason: string) => void;
}

export const MIN_TOKEN_LENGTH = 32;

const NOT_CONNECTED =
  'HaoStudy is not reachable. Ask the user to open HaoStudy in the browser and to check that AI access is switched on in Settings, AI access, and that this client uses the current access key from there.';

/** Asking another tab could do the same thing twice, so the assistant has to decide. */
const MAYBE_DONE = 'The call may have been carried out. Check that before you repeat it.';

/** Nothing has happened yet, and another tab may be able to answer. */
class NotStartedError extends Error {}

interface Timeouts {
  hello: number;
  start: number;
  finish: number;
}

/**
 * The open tabs of the app. A tab names its token when it connects, and a call only ever reaches
 * tabs with exactly the token of the caller. The server itself has no secret and no data.
 */
export function createTabs(timeouts: Timeouts = { hello: 5_000, start: 4_000, finish: 60_000 }) {
  const tabs = new Set<Tab>();
  const calls = new Map<number, Call>();
  let nextId = 1;

  function connect(socket: WebSocket): void {
    let tab: Tab | null = null;
    const tooLate = setTimeout(() => socket.close(), timeouts.hello);
    socket.on('message', (data) => {
      const message = parse(String(data));
      if (!message) return socket.close();
      if (tab) return receive(tab, message);
      if (message.type !== 'hello' || message.token.length < MIN_TOKEN_LENGTH) {
        return socket.close();
      }
      clearTimeout(tooLate);
      const { token, focusedAt, version } = message;
      tab = { socket, token, focusedAt, isOutdated: version !== TOOLS_VERSION };
      tabs.add(tab);
      send(tab, { type: 'welcome' });
    });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      clearTimeout(tooLate);
      if (!tab) return;
      tabs.delete(tab);
      for (const call of calls.values()) {
        if (call.tab === tab) call.giveUp('The tab was closed.');
      }
    });
  }

  function receive(tab: Tab, message: TabMessage): void {
    if (message.type === 'hello') return;
    if (message.type === 'focused') {
      tab.focusedAt = message.at;
      return;
    }
    const call = calls.get(message.id);
    // Only the tab that was asked may answer.
    if (call?.tab !== tab) return;
    if (message.type === 'ready') call.onReady();
    else if (message.type === 'unable') call.onUnable(message.reason);
    else if (message.type === 'done') call.resolve(message.content);
    else call.reject(new Error(message.message));
  }

  async function callTab(tab: Tab, tool: ToolName, args: object): Promise<ToolContent[]> {
    const id = nextId++;
    let timer: NodeJS.Timeout | undefined;
    try {
      return await new Promise((resolve, reject) => {
        let started = false;
        const giveUp = (reason: string) =>
          reject(
            started
              ? new Error(`${reason} ${MAYBE_DONE}`)
              : new NotStartedError(`${reason} Ask the user to open the HaoStudy tab.`),
          );
        const onUnable = (reason: string) => reject(new NotStartedError(reason));
        const giveUpAfter = (delay: number, reason: string) => {
          clearTimeout(timer);
          timer = setTimeout(() => giveUp(reason), delay);
        };
        const onReady = () => {
          started = true;
          giveUpAfter(timeouts.finish, 'HaoStudy did not answer in time.');
          send(tab, { type: 'go', id });
        };
        calls.set(id, { tab, onReady, onUnable, resolve, reject, giveUp });
        giveUpAfter(timeouts.start, 'The browser has suspended the tab.');
        send(tab, { type: 'call', id, tool, args: { ...args } });
      });
    } finally {
      clearTimeout(timer);
      calls.delete(id);
    }
  }

  /** Asks the tab the user looked at last, and another one if that one does not begin. */
  async function callAnyTab(token: string, tool: ToolName, args: object): Promise<ToolContent[]> {
    const candidates = [...tabs]
      .filter((tab) => tab.token === token)
      .toSorted((a, b) => b.focusedAt - a.focusedAt);
    let problem: string | null = null;
    for (const tab of candidates) {
      try {
        if (tab.isOutdated) throw new NotStartedError(PAGE_IS_OUTDATED);
        return await callTab(tab, tool, args);
      } catch (error) {
        if (!(error instanceof NotStartedError)) throw error;
        // The one that the user looked at last is the easiest to find.
        problem ??= error.message;
      }
    }
    throw new Error(problem ?? NOT_CONNECTED);
  }

  return { connect, call: callAnyTab };
}

const send = (tab: Tab, message: ServerMessage): void => tab.socket.send(JSON.stringify(message));

const isNumber = (value: unknown): value is number => Number.isFinite(value);

/** Anybody on this computer can send something here, so nothing about its form is certain. */
function parse(text: string): TabMessage | null {
  let message: Partial<Record<string, unknown>> | null;
  try {
    message = JSON.parse(text) as typeof message;
  } catch {
    return null;
  }
  const isValid =
    message !== null &&
    typeof message === 'object' &&
    ((message.type === 'hello' &&
      typeof message.token === 'string' &&
      isNumber(message.focusedAt) &&
      ['string', 'undefined'].includes(typeof message.version)) ||
      (message.type === 'focused' && isNumber(message.at)) ||
      (message.type === 'ready' && isNumber(message.id)) ||
      (message.type === 'unable' && isNumber(message.id) && typeof message.reason === 'string') ||
      (message.type === 'done' && isNumber(message.id) && Array.isArray(message.content)) ||
      (message.type === 'failed' && isNumber(message.id) && typeof message.message === 'string'));
  return isValid ? (message as TabMessage) : null;
}
