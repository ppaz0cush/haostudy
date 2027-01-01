import { MEMORY_PATH } from '@/domain/remembered';
import type { Changes, Memory, Texts } from './memory';

/** What the page gets back. The server: `server/render/memory.ts`. */
interface Answer {
  version: number;
  /** Only when it is not what the page knows. */
  texts?: Texts;
}

/** Most pages write several things with one click. */
const QUIET = 300;
/** While he goes on writing. */
const LONGEST = 3_000;
/** What he has done so long ago is not why the page changes something now. */
const HIS = 5_000;
/** A page with a clock writes every second, and each time that it is saved counts for the whole day. */
const WITHOUT_HIM = 60_000;
const RETRIES = [1_000, 2_000, 5_000, 10_000, 30_000];
/** In bytes. More than that, a browser does not send for a page that is being closed. */
const MOST_ON_LEAVING = 60_000;
/** An answer that takes longer does not come any more. */
const PATIENCE = 20_000;
/** When he comes back to the page after at least this time, it asks whether there is something new. */
const REST = 3_000;
/** When he goes on in a window that was in front all the time, perhaps after he has used another computer. */
const PAUSE = 60_000;
const FIRST_LOOK = 500;

const WORDS = {
  offline: 'Not saved yet. Trying again…',
  closed: 'What you change here is not saved any more. Open this page again in HaoStudy.',
  full: 'This page remembers more than there is room for. What you change now is not saved.',
};

interface Options {
  token: string;
  version: number;
  memory: Memory;
  say: (text: string | null) => void;
  /** Something was changed elsewhere, and is here now. */
  onNews: (names: readonly string[]) => void;
}

const sizeOf = (text: string): number => new TextEncoder().encode(text).length;

export function createSaving({ token, version: given, memory, say, onNews }: Options) {
  const address = new URL(MEMORY_PATH, window.location.origin).href;
  let version = given;
  let isBusy = false;
  let isLeaving = false;
  let failures = 0;
  /** Nothing helps any more but to open the page again. */
  let isOver = false;
  let timer = 0;
  let plannedFor = 0;
  let waitingSince = 0;
  let actedAt = 0;
  let askedAt = Date.now();

  const isUnsaved = (): boolean => Object.keys(memory.changes()).length > 0;

  async function send(content: object): Promise<Response> {
    const body = JSON.stringify({ token, version, ...content });
    const request = (keepalive: boolean): Promise<Response> =>
      fetch(address, {
        method: 'POST',
        body,
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(PATIENCE),
        keepalive,
      });
    if (sizeOf(body) > MOST_ON_LEAVING) return request(false);
    // It arrives also when he closes the page right after a click. All that is on its way at the same time has to share the room for that.
    return request(true).catch((error: unknown) => {
      if (isLeaving || !(error instanceof TypeError)) throw error;
      return request(false);
    });
  }

  /** Nobody hears the answer any more. So the server brings it together with what somebody else may have saved. */
  function sendLast(): void {
    const changes = memory.changes();
    const whole = { changes, bases: memory.basesOf(changes), isLast: true };
    const isSmall = sizeOf(JSON.stringify(whole)) < MOST_ON_LEAVING;
    void send(isSmall ? whole : { changes, isLast: true }).catch(() => {});
  }

  /** Returns whether to go on at once, because something was not sent yet. */
  async function exchange(): Promise<boolean> {
    const changes: Changes = memory.changes();
    const hasChanges = Object.keys(changes).length > 0;
    if (hasChanges) memory.noteSent(changes);
    askedAt = Date.now();
    const response = await send(hasChanges ? { changes } : {});
    if (response.status === 404 || response.status === 413) {
      isOver = response.status === 404;
      say(isOver ? WORDS.closed : WORDS.full);
      return false;
    }
    // 409: somebody else was faster. Both are brought together here, and sent again.
    if (!response.ok && response.status !== 409) throw new Error(`Answer ${response.status}`);
    const { version: newest, texts } = (await response.json()) as Answer;
    if (response.ok && hasChanges) memory.noteSaved(changes);
    version = newest;
    const news = texts ? memory.takeIn(texts) : [];
    if (news.length > 0) onNews(news);
    return isUnsaved();
  }

  async function run(): Promise<void> {
    clearTimeout(timer);
    timer = 0;
    waitingSince = 0;
    if (isBusy || isOver) return;
    isBusy = true;
    let isMore = false;
    try {
      isMore = await exchange();
      failures = 0;
      if (!isOver && !isUnsaved()) say(null);
    } catch {
      if (isUnsaved()) say(WORDS.offline);
      const delay = RETRIES[Math.min(failures++, RETRIES.length - 1)]!;
      timer = window.setTimeout(() => void run(), delay);
    } finally {
      isBusy = false;
    }
    if (isMore) plan();
  }

  function plan(): void {
    if (isOver) return;
    if (isLeaving) {
      sendLast();
      return;
    }
    // A try that has failed has a time of its own.
    if (timer && failures > 0) return;
    const now = Date.now();
    waitingSince ||= now;
    const isHis = now - actedAt < HIS;
    const delay = isHis
      ? Math.min(QUIET, Math.max(0, waitingSince + LONGEST - now))
      : Math.max(QUIET, askedAt + WITHOUT_HIM - now);
    // What he has done just before must not wait for what the page does by itself.
    if (timer && !isHis && plannedFor < now + delay) return;
    clearTimeout(timer);
    plannedFor = now + delay;
    timer = window.setTimeout(() => void run(), delay);
  }

  const look = (rest: number): void => {
    if (document.visibilityState !== 'visible' || isBusy) return;
    if ((failures > 0 && isUnsaved()) || Date.now() - askedAt > rest) void run();
  };

  return {
    /** Something has changed. */
    plan,
    isUnsaved,
    /** He has just done something. */
    noteAction: (): void => void (actedAt = Date.now()),
    start(): void {
      for (const type of ['focus', 'online', 'pageshow']) {
        window.addEventListener(type, () => look(REST));
      }
      for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
        window.addEventListener(type, () => look(PAUSE), { capture: true, passive: true });
      }
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') look(REST);
        else if (isUnsaved()) void run();
      });
      // The browser can also have asked for this page before the one from before, or from another tab, has sent its last change.
      setTimeout(() => void run(), FIRST_LOOK);
      window.addEventListener('pagehide', () => {
        isLeaving = true;
        if (isUnsaved() && !isOver) sendLast();
      });
      // It was only put aside, and he has gone back to it.
      window.addEventListener('pageshow', () => void (isLeaving = false));
      window.addEventListener('beforeunload', (event) => {
        if (!isUnsaved() || isOver) return;
        // Some pages reset themselves with `localStorage.clear(); location.reload()`. This should be there before the browser asks for the page again.
        void run();
        const isTooLarge = sizeOf(JSON.stringify(memory.changes())) > MOST_ON_LEAVING;
        if (failures > 0 || isTooLarge) event.preventDefault();
      });
    },
  };
}
