import { API_PATH, OPEN_TAB_PATH, type MessageFromTab, type MessageToTab } from '@/contract';
import { checkNow, connection, useAccess } from '@/data';
import { BUILD } from '@/shared/config/build-info';
import { openPage, type Navigate } from './open-page';
import { describeScreen } from './screen';

const SHORTEST_PAUSE = 2_000;
const LONGEST_PAUSE = 30_000;
/** The server answers at once. When it does not, the computer has slept and the connection is gone. */
const LONGEST_SILENCE = 5_000;
/** Without the server, the page still knows what it has loaded. */
const LONGEST_CHECK = 2_000;

const wait = (time: number) => new Promise<void>((resolve) => setTimeout(resolve, time));

/**
 * Keeps this tab connected with the server on the user's own computer, and does what an AI asks for. Nobody is told when it does not work: it tries
 * again. Returns what ends it.
 */
export function connectTab(navigate: Navigate): () => void {
  const ending = new AbortController();
  const { signal } = ending;
  // A tab that was opened in the background has not been looked at yet.
  let usedAt = document.visibilityState === 'visible' ? Date.now() : 0;
  let onLook = () => {};
  const look = () => {
    if (document.visibilityState !== 'visible') return;
    usedAt = Date.now();
    onLook();
  };
  window.addEventListener('focus', look, { signal });
  document.addEventListener('visibilitychange', look, { signal });

  /** Lasts as long as the connection. Returns whether there was one. */
  async function stay(): Promise<boolean> {
    // The user has to sign in or to reload the page first.
    if (useAccess.getState().problem) return false;
    const { ticket } = await connection.send<{ ticket: string }>('POST', OPEN_TAB_PATH);
    if (signal.aborted) return false;
    const socket = new WebSocket(
      `${window.location.origin.replace(/^http/, 'ws')}${API_PATH}${OPEN_TAB_PATH}/${ticket}`,
    );
    let isWelcome = false;
    let silence: ReturnType<typeof setTimeout> | undefined;
    const send = (message: MessageFromTab) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    };
    await new Promise<void>((resolve) => {
      onLook = () => {
        send({ type: 'here', usedAt });
        clearTimeout(silence);
        silence = setTimeout(resolve, LONGEST_SILENCE);
      };
      socket.onopen = onLook;
      socket.onclose = () => resolve();
      socket.onmessage = ({ data }: MessageEvent<string>) => {
        const message = JSON.parse(data) as MessageToTab;
        if (message.type !== 'welcome') return void answer(message, navigate).then(send);
        isWelcome = true;
        clearTimeout(silence);
      };
      signal.addEventListener('abort', () => resolve());
    });
    clearTimeout(silence);
    socket.close();
    return isWelcome;
  }

  async function keepTrying() {
    let pause = SHORTEST_PAUSE;
    while (!signal.aborted) {
      const wasConnected = await stay().catch(() => false);
      pause = wasConnected ? SHORTEST_PAUSE : Math.min(LONGEST_PAUSE, pause * 2);
      const looked = new Promise<void>((resolve) => (onLook = resolve));
      await Promise.race([wait(pause), looked]);
    }
  }
  void keepTrying();
  return () => ending.abort();
}

async function answer(
  message: Exclude<MessageToTab, { type: 'welcome' }>,
  navigate: Navigate,
): Promise<MessageFromTab> {
  const { id } = message;
  if (message.type === 'ask') {
    const reason = await findProblem(message.commit);
    return reason ? { type: 'unable', id, reason } : { type: 'ready', id };
  }
  try {
    if (message.open) await openPage(message.open, navigate);
    return { type: 'done', id, ...describeScreen() };
  } catch (error) {
    return { type: 'failed', id, reason: (error as Error).message };
  }
}

const REASONS = {
  outdated: 'HaoStudy was updated. Ask the user to reload its page',
  'signed-out': 'The user is signed out. Ask the user to sign in to HaoStudy again',
};

/**
 * Why an AI has to wait for the user. A page in the background does not look for changes, such as those that the AI has made a moment ago. Asking for
 * them also shows whether the page may still use the server.
 */
async function findProblem(commit: string): Promise<string | null> {
  if (commit !== BUILD.commit) return REASONS.outdated;
  await Promise.race([checkNow(), wait(LONGEST_CHECK)]);
  const { problem } = useAccess.getState();
  return problem && REASONS[problem];
}
