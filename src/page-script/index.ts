import { createFields } from './fields';
import { createMemory, type Texts } from './memory';
import { createNotice } from './notice';
import { createSaving } from './saving';
import { createLocalStorage, createSessionStorage } from './storage';

/** Where a cursor can be. A click leaves the focus on a check box as well. */
const WRITTEN = 'textarea,select,[contenteditable],input:not([type=checkbox],[type=radio])';

/** What the server has written into the page (`server/render/memory.ts`). */
interface Given {
  token: string;
  version: number;
  texts: Texts;
  /** Names the version of its HTML. */
  html: string;
}

/**
 * Comes before everything else in a private page of Render, and lets it remember on every computer what the user ticks and writes: docs/decisions/0029-private-pages-remember.md. The page
 * cannot know it, and may do anything. So nothing here relies on the page, and a mistake here must not stop it.
 */
function begin(): void {
  const script = document.currentScript as HTMLScriptElement;
  const { token, version, texts, html } = JSON.parse(script.dataset.given!) as Given;
  script.remove();

  const memory = createMemory(texts, () => saving.plan());
  const local = createLocalStorage(memory);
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

  const fields = createFields(memory, { html, local });
  /** Nothing that is in the page can be told to read its `localStorage` again. So it starts again, at a moment when that does not disturb him. */
  let isOutdated = false;
  let usedAt = 0;
  const restart = (): void => {
    if (saving.isUnsaved()) return;
    const isWriting = document.activeElement?.matches(WRITTEN);
    if (document.visibilityState === 'visible' && (isWriting || Date.now() - usedAt < 2_000))
      return;
    window.location.reload();
  };
  const saving = createSaving({
    token,
    version,
    memory,
    say: createNotice(),
    onNews: (names) => {
      if (!names.some((name) => name.startsWith('l:'))) fields.follow(names);
      else if (!isOutdated) {
        isOutdated = true;
        setInterval(restart, 1_000);
        restart();
      }
    },
  });
  saving.start();
  for (const type of ['pointerdown', 'keydown']) {
    window.addEventListener(type, () => (usedAt = Date.now()), { capture: true, passive: true });
  }

  const whenLoaded = (): void => void setTimeout(fields.start);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', whenLoaded);
  } else whenLoaded();
}

begin();
