import type { Memory, Texts } from './memory';

/** Everything that the page sends, and what it gets back. The server: `server/render/memory.ts`. */
interface Answer {
  version: number;
  /** Only when it is not what the page knows. */
  texts?: Texts;
}

/** Most pages write several things with one click. */
const QUIET = 300;
/** While he goes on writing. */
const LONGEST = 3_000;
const RETRIES = [1_000, 2_000, 5_000, 10_000, 30_000];
/** More than that, a browser does not send for a page that is being closed. */
const MOST_ON_LEAVING = 60_000;
/** When he comes back to the page after at least this time, it asks whether there is something new. */
const REST = 3_000;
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

export function createSaving({ token, version: given, memory, say, onNews }: Options) {
  // The page may replace what it likes, and cannot stop this.
  const { fetch } = window;
  const address = new URL('/.memory', window.location.href).href;
  let version = given;
  let isBusy = false;
  let failures = 0;
  /** Nothing helps any more but to open the page again. */
  let isOver = false;
  let timer = 0;
  let waitingSince = 0;
  let askedAt = Date.now();

  const isUnsaved = (): boolean => Object.keys(memory.changes()).length > 0;

  function send(content: object): Promise<Response> {
    const body = JSON.stringify({ token, version, ...content });
    return fetch.call(window, address, {
      method: 'POST',
      body,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      // It arrives also when he closes the page right after a click.
      keepalive: body.length < MOST_ON_LEAVING,
    });
  }

  function takeIn({ version: newest, texts }: Answer): void {
    version = newest;
    const names = texts ? memory.takeIn(texts) : [];
    if (names.length > 0) onNews(names);
  }

  /** Returns whether to go on at once, because something was not sent yet. */
  async function exchange(): Promise<boolean> {
    const changes = memory.changes();
    const response = await send(isUnsaved() ? { changes } : {});
    askedAt = Date.now();
    if (response.status === 404 || response.status === 413) {
      isOver = response.status === 404;
      say(isOver ? WORDS.closed : WORDS.full);
      return false;
    }
    // 409: somebody else was faster. Both are brought together here, and sent again.
    if (!response.ok && response.status !== 409) throw new Error(`Answer ${response.status}`);
    const answer = (await response.json()) as Answer;
    if (response.ok) memory.noteSaved(changes);
    takeIn(answer);
    return isUnsaved();
  }

  async function run(): Promise<void> {
    clearTimeout(timer);
    timer = 0;
    waitingSince = 0;
    if (isBusy || isOver) return;
    isBusy = true;
    try {
      const isMore = await exchange();
      failures = 0;
      if (isMore) plan();
      else if (!isOver && !isUnsaved()) say(null);
    } catch {
      if (isUnsaved()) say(WORDS.offline);
      const delay = RETRIES[Math.min(failures++, RETRIES.length - 1)];
      timer = window.setTimeout(() => void run(), delay);
    } finally {
      isBusy = false;
    }
  }

  function plan(): void {
    // A try that has failed has a time of its own.
    if (isOver || (timer && failures > 0)) return;
    waitingSince ||= Date.now();
    clearTimeout(timer);
    const delay = Math.min(QUIET, Math.max(0, waitingSince + LONGEST - Date.now()));
    timer = window.setTimeout(() => void run(), delay);
  }

  function look(): void {
    if (document.visibilityState !== 'visible' || isBusy) return;
    if (isUnsaved() || Date.now() - askedAt > REST) void run();
  }

  return {
    /** Something has changed. */
    plan,
    isUnsaved,
    start(): void {
      for (const type of ['focus', 'online', 'pageshow']) window.addEventListener(type, look);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') look();
        else if (isUnsaved() && !isOver) void run();
      });
      // The browser can also have asked for this page before the one from before, or from another tab, has sent its last change.
      setTimeout(() => void run(), FIRST_LOOK);
      window.addEventListener('pagehide', () => {
        // Nobody hears the answer any more, so the server takes this whatever has happened in between.
        if (isUnsaved() && !isOver) {
          void send({ changes: memory.changes(), isLast: true }).catch(() => {});
        }
      });
      window.addEventListener('beforeunload', (event) => {
        if (!isUnsaved() || isOver) return;
        // Some pages reset themselves with `localStorage.clear(); location.reload()`. This should be there before the browser asks for the page again.
        void run();
        const isTooLarge = JSON.stringify(memory.changes()).length > MOST_ON_LEAVING / 2;
        if (failures > 0 || isTooLarge) event.preventDefault();
      });
    },
  };
}
