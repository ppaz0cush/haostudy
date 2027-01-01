import { createFields } from './fields';
import { createLoopGuard } from './loops';
import { createMemory, type Texts } from './memory';
import { createNotice } from './notice';
import { createSaving } from './saving';
import { createLocalStorage, createSessionStorage } from './storage';

/** Where a cursor can be. A click leaves the focus on a check box as well. */
const WRITTEN = 'textarea,select,[contenteditable],input:not([type=checkbox],[type=radio])';
/** What he has done shows after a moment, and some pages write down what they keep even later. */
const LOOKS = [0, 300, 1_500];

/** What the server has written into the page (`server/render/memory.ts`). */
interface Given {
  token: string;
  version: number;
  texts: Texts;
  /** Names the version of its HTML. */
  html: string;
}

/**
 * Comes before everything else in a private page of Render, and lets it remember on every computer what the user ticks and writes: docs/decisions/0030-private-pages-remember.md. The page
 * cannot know it, and may do anything. So nothing here relies on the page, and a mistake here must not stop it.
 */
function begin(): void {
  const script = document.currentScript as HTMLScriptElement;
  const { token, version, texts, html } = JSON.parse(script.dataset.given!) as Given;
  script.remove();

  const memory = createMemory(texts, () => saving.plan());
  const loop = createLoopGuard();
  const fields = createFields(memory, {
    html,
    isLooping: loop.isLooping,
    onFill: loop.noteFilling,
    onCounted: () => {
      // Not only after a minute.
      saving.noteAction();
      beginAnew();
    },
  });
  const local = createLocalStorage(memory, fields.noteWrite);
  for (const [name, storage] of [
    ['localStorage', local.storage],
    ['sessionStorage', createSessionStorage()],
  ] as const) {
    Object.defineProperty(window, name, {
      configurable: true,
      enumerable: true,
      get: () => storage,
    });
  }
  // It would stop a page that asks for it. Such a page is rare, and has none here.
  Object.defineProperty(document, 'cookie', { configurable: true, get: () => '', set: () => {} });

  let usedAt = 0;
  let waiting = 0;
  /** Nothing that is in the page can be told to read its `localStorage` again. So it starts again once, at a moment when that does not disturb him. */
  const restart = (): void => {
    const isWriting = document.activeElement?.matches(WRITTEN);
    const isInTheWay = isWriting || Date.now() - usedAt < 2_000;
    if (saving.isUnsaved() || (document.visibilityState === 'visible' && isInTheWay)) return;
    clearInterval(waiting);
    window.location.reload();
  };
  const beginAnew = (): void => {
    if (waiting) return;
    waiting = window.setInterval(restart, 1_000);
    restart();
  };
  const saving = createSaving({
    token,
    version,
    memory,
    say: createNotice(),
    onNews: (names) => {
      const isOutdated = names.some(
        (name) => name.startsWith('l:') && !fields.isQuiet(name.slice(2)),
      );
      if (isOutdated) beginAnew();
      else fields.follow(names);
    },
  });
  saving.start();

  for (const type of ['pointerdown', 'keydown']) {
    const note = (): void => {
      usedAt = Date.now();
      loop.noteUser();
    };
    window.addEventListener(type, note, { capture: true, passive: true });
  }
  // What the page does by itself is no wish of his.
  let looks: number[] = [];
  const notice = (event: Event): void => {
    if (!event.isTrusted) return;
    saving.noteAction();
    fields.noteAction(event.target);
    looks.forEach(clearTimeout);
    looks = LOOKS.map((delay) => window.setTimeout(fields.look, delay));
  };
  for (const type of ['click', 'input', 'change', 'keyup']) {
    window.addEventListener(type, notice, { capture: true, passive: true });
  }

  const whenRead = (): void => void setTimeout(() => fields.start(local));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', whenRead);
  else whenRead();
}

begin();
