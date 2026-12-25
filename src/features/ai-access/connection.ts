import { create } from 'zustand';
import { checkNow, useAccess } from '@/data';
import { nowIso } from '@/domain';
import { useAiAccess, useLastAiCall } from './access-store';
import { getScreen, getSettings, openInApp } from './app-tools';
import { getAttachment, getGraph, getOverview, getRecord, listRecords } from './read-tools';
import { search } from './search';
import {
  PAGE_IS_OUTDATED,
  TAB_PATH,
  TOOLS_VERSION,
  type ServerMessage,
  type TabMessage,
  type ToolContent,
  type ToolName,
} from './tools';

type Navigate = (path: string) => void | Promise<void>;
type ToolCall = Extract<ServerMessage, { type: 'call' }>;

/** Not available: the last attempt failed, for example because the server runs without AI access. */
type AiConnectionStatus = 'connecting' | 'ready' | 'not-available';
export const useAiConnection = create<{ status: AiConnectionStatus }>()(() => ({
  status: 'connecting',
}));

// The server has checked the arguments against the definitions in `tools.ts`.
type Args<T extends (args: never) => unknown> = Parameters<T>[0];
const run: Record<
  ToolName,
  (args: object, navigate: Navigate) => ToolContent[] | Promise<ToolContent[]>
> = {
  get_overview: getOverview,
  search: (args) => search(args as Args<typeof search>),
  list_records: (args) => listRecords(args as Args<typeof listRecords>),
  get_record: (args) => getRecord(args as Args<typeof getRecord>),
  get_graph: (args) => getGraph(args as Args<typeof getGraph>),
  get_attachment: (args) => getAttachment(args as Args<typeof getAttachment>),
  get_settings: getSettings,
  get_screen: getScreen,
  navigate: (args, navigate) => openInApp(args, navigate),
};

/** Whatever a tool returns, the key itself never leaves the app. */
const withoutKey = (content: ToolContent[]): ToolContent[] => {
  const { token } = useAiAccess.getState();
  return content.map((part) =>
    part.type === 'text' && token
      ? { ...part, text: part.text.replaceAll(token, '[hidden]') }
      : part,
  );
};

const UNABLE = {
  outdated: PAGE_IS_OUTDATED,
  'signed-out': 'The user is signed out. Ask the user to sign in to HaoStudy again.',
};

/** Without the server, the page still knows what it has loaded. */
const LONGEST_CHECK = 2_000;

/**
 * A page in the background does not look for changes, such as those that a program has made a moment ago. Asking for
 * them also shows whether the page may still use the server.
 */
async function findProblem(): Promise<string | null> {
  await Promise.race([checkNow(), new Promise((done) => setTimeout(done, LONGEST_CHECK))]);
  const { problem } = useAccess.getState();
  return problem && UNABLE[problem];
}

const RETRY_MIN = 2_000;
const RETRY_MAX = 30_000;

/**
 * Connects this tab to the server that serves the app, as long as AI access is switched on, and
 * answers its calls. Returns a function that ends it.
 */
export function startAiConnection(navigate: Navigate): () => void {
  let socket: WebSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = RETRY_MIN;
  // A tab that was opened in the background has not been looked at yet.
  let focusedAt = document.visibilityState === 'visible' ? Date.now() : 0;

  const send = (message: TabMessage, to = socket) => {
    if (to?.readyState === WebSocket.OPEN) to.send(JSON.stringify(message));
  };

  const answer = async ({ id, tool, args }: ToolCall, from: WebSocket) => {
    try {
      const content = await run[tool](args, navigate);
      // Access may have been withdrawn while the tool was working.
      if (from !== socket) return;
      useLastAiCall.setState({ at: nowIso(), tool });
      send({ type: 'done', id, content: withoutKey(content) }, from);
    } catch (error) {
      send(
        { type: 'failed', id, message: error instanceof Error ? error.message : String(error) },
        from,
      );
    }
  };

  const prepare = async ({ id }: ToolCall, from: WebSocket) => {
    const reason = await findProblem();
    send(reason ? { type: 'unable', id, reason } : { type: 'ready', id }, from);
  };

  const disconnect = () => {
    clearTimeout(retry);
    const previous = socket;
    socket = null;
    previous?.close();
    useAiConnection.setState({ status: 'connecting' });
  };

  const connect = () => {
    const { enabled, token } = useAiAccess.getState();
    if (!enabled || !token) return;
    const current = new WebSocket(`${window.location.origin.replace(/^http/, 'ws')}${TAB_PATH}`);
    socket = current;
    const waiting = new Map<number, ToolCall>();
    current.onopen = () =>
      send({ type: 'hello', token, focusedAt, version: TOOLS_VERSION }, current);
    current.onmessage = ({ data }: MessageEvent<string>) => {
      const message = JSON.parse(data) as ServerMessage;
      if (current !== socket) return;
      if (message.type === 'call') {
        waiting.set(message.id, message);
        void prepare(message, current);
      } else if (message.type === 'go') {
        const call = waiting.get(message.id);
        waiting.delete(message.id);
        if (call) void answer(call, current);
      } else {
        delay = RETRY_MIN;
        useAiConnection.setState({ status: 'ready' });
      }
    };
    current.onclose = () => {
      if (current !== socket) return;
      const wasReady = useAiConnection.getState().status === 'ready';
      useAiConnection.setState({ status: wasReady ? 'connecting' : 'not-available' });
      retry = setTimeout(connect, delay);
      delay = Math.min(RETRY_MAX, delay * 2);
    };
  };

  const onFocus = () => {
    focusedAt = Date.now();
    send({ type: 'focused', at: focusedAt });
  };
  const onVisible = () => document.visibilityState === 'visible' && onFocus();
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisible);
  const stopWatching = useAiAccess.subscribe((next, previous) => {
    if (next.enabled === previous.enabled && next.token === previous.token) return;
    delay = RETRY_MIN;
    disconnect();
    connect();
  });
  connect();
  return () => {
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisible);
    stopWatching();
    disconnect();
  };
}
