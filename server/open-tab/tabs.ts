import {
  messageFromTab,
  type MessageFromTab,
  type MessageToTab,
  type PageRequest,
} from '@/contract';
import { ApiError } from '../http/errors';
import { createOutbox, type Outbox } from './outbox';

declare const HAOSTUDY_BUILD: { commit: string };

type Answer = Exclude<MessageFromTab, { type: 'here' }> | { type: 'gone' } | { type: 'late' };
type Question = { type: 'ask'; commit: string } | { type: 'do'; open?: PageRequest };

interface Tab {
  /** When the user has looked at it last, by the clock of the browser. */
  usedAt: number;
  outbox: Outbox<MessageToTab>;
  /** Who waits for an answer, by the number of the question. */
  waiting: Map<number, (answer: Answer) => void>;
  forget: () => void;
}

/** All requests share it, because the server on the user's own computer is one process. */
const tabs = new Set<Tab>();
let lastQuestion = 0;

/** A tab that is awake answers within a moment. */
const LONGEST_START = 4_000;
const LONGEST_WORK = 20_000;

/** Belongs to the request that has accepted the connection. Nobody else may use the socket. */
export function keepConnection(socket: WebSocket): void {
  const outbox = createOutbox<MessageToTab>();
  const waiting: Tab['waiting'] = new Map();
  const tab: Tab = {
    usedAt: 0,
    outbox,
    waiting,
    forget() {
      tabs.delete(tab);
      outbox.close();
      for (const answer of waiting.values()) answer({ type: 'gone' });
    },
  };
  socket.addEventListener('message', ({ data }) => {
    const message = read(data);
    if (!message) return tab.forget();
    if (message.type !== 'here') return waiting.get(message.id)?.(message);
    tab.usedAt = message.usedAt;
    outbox.put({ type: 'welcome' });
  });
  socket.addEventListener('close', tab.forget);
  socket.addEventListener('error', tab.forget);
  tabs.add(tab);
  void outbox
    .empty((message) => socket.send(JSON.stringify(message)))
    .then(() => socket.close(), tab.forget);
}

function read(data: unknown): MessageFromTab | null {
  try {
    return messageFromTab.parse(JSON.parse(String(data)));
  } catch {
    return null;
  }
}

async function ask(tab: Tab, question: Question, time: number): Promise<Answer> {
  if (!tabs.has(tab)) return { type: 'gone' };
  const id = ++lastQuestion;
  const { promise, resolve } = Promise.withResolvers<Answer>();
  const timer = setTimeout(() => resolve({ type: 'late' }), time);
  tab.waiting.set(id, resolve);
  tab.outbox.put({ ...question, id });
  try {
    return await promise;
  } finally {
    clearTimeout(timer);
    tab.waiting.delete(id);
  }
}

const NOT_OPEN =
  'HaoStudy is not open in a browser on this computer. Ask the user to open it, or to click into its tab when it is open already';

/** Why a tab cannot do anything now. Nothing has happened yet then, so another one can be asked. */
async function findProblem(tab: Tab): Promise<string | null> {
  const answer = await ask(tab, { type: 'ask', commit: HAOSTUDY_BUILD.commit }, LONGEST_START);
  if (answer.type === 'ready') return null;
  if (answer.type === 'unable') return answer.reason;
  if (answer.type !== 'late') return NOT_OPEN;
  // Suspended by the browser, or gone without a word while the computer slept. It connects again when it wakes up.
  tab.forget();
  return 'The browser has suspended the tab with HaoStudy. Ask the user to click into it';
}

/** The tab that the user has used last, or another one when that one cannot. */
async function findTab(): Promise<Tab> {
  const [latest, ...others] = [...tabs].toSorted((a, b) => b.usedAt - a.usedAt);
  if (!latest) throw new ApiError('unavailable', NOT_OPEN);
  const problem = await findProblem(latest);
  if (problem === null) return latest;
  // All at once, so that nobody waits for one suspended tab after the other.
  const problems = await Promise.all(others.map(findProblem));
  const found = others.find((_, index) => problems[index] === null);
  // The user finds the one that he has used last most easily.
  if (!found) throw new ApiError('unavailable', problem);
  return found;
}

/**
 * Opens a page in an open tab, if there is one to open, and describes what the user sees then. Once a tab was told to do it, no other one is asked:
 * it may have been done, even when no answer comes.
 */
export async function lookAtScreen(open?: PageRequest): Promise<Extract<Answer, { type: 'done' }>> {
  const tab = await findTab();
  const answer = await ask(tab, { type: 'do', ...(open && { open }) }, LONGEST_WORK);
  if (answer.type === 'done') return answer;
  if (answer.type === 'failed') throw new ApiError('refused', answer.reason);
  const reason =
    answer.type === 'late'
      ? 'The tab with HaoStudy did not answer in time'
      : 'The tab with HaoStudy was closed';
  throw new ApiError(
    'unavailable',
    open
      ? `${reason}. The page may have been opened: look at the screen before you repeat it`
      : reason,
  );
}
