import type { StoreApi } from 'zustand';
import { isSearchSetting, type Settings } from '@/contract';
import { isPreference, isSame } from '@/domain';
import { usePreferences } from '@/shared/preferences';
import { isLastBackup, useLastBackup } from './last-backup';
import { getGateway } from './persistence';
import { SEARCH_SETTINGS } from './search-templates';

/**
 * What the user has chosen is the same on all computers. Each browser has a copy, so that the app starts without
 * waiting for it, and exchanges it with the server in the background.
 *
 * When two computers disagree, the last change of a setting counts, for each setting on its own. That is less than
 * what is done for knowledge, on purpose: a setting is one choice of one person, who expects to see what he has
 * chosen last, and who can choose again. There is nothing to merge and nothing to lose.
 */
interface SharedStore {
  prefix: string;
  store: Pick<StoreApi<object>, 'getState' | 'getInitialState' | 'setState' | 'subscribe'>;
  /** Another version of the app may have stored something that this one does not know. */
  isKnown: (key: string, value: unknown) => boolean;
}
const STORES: readonly SharedStore[] = [
  { prefix: 'preferences.', store: usePreferences, isKnown: isPreference },
  { prefix: 'last-backup.', store: useLastBackup, isKnown: isLastBackup },
  { prefix: '', store: SEARCH_SETTINGS, isKnown: isSearchSetting },
];

/** What the server does not know yet. All tabs share it, and it survives closing the browser. */
const UNSENT = 'haostudy:unsent-settings';

function readUnsent(): Settings {
  try {
    return (JSON.parse(localStorage.getItem(UNSENT) ?? '{}') as Settings | null) ?? {};
  } catch {
    return {};
  }
}

function writeUnsent(settings: Settings): void {
  try {
    if (Object.keys(settings).length === 0) localStorage.removeItem(UNSENT);
    else localStorage.setItem(UNSENT, JSON.stringify(settings));
  } catch (error) {
    // The browser has no space left. The choice applies in this browser until it is made again.
    console.warn(error);
  }
}

let isShowing = false;
/**
 * Applies settings in this tab, without taking that for a choice of the user. `null` is what the server says when the only
 * choice there ever was has been taken back.
 */
function show(settings: Settings): void {
  isShowing = true;
  try {
    for (const { prefix, store, isKnown } of STORES) {
      const current = store.getState() as Settings;
      const initial = store.getInitialState() as Settings;
      const names = Object.keys(settings).filter((name) => name.startsWith(prefix));
      const news = names.flatMap((name) => {
        const key = name.slice(prefix.length);
        const setting = settings[name];
        const value = setting === null ? initial[key] : setting;
        return isKnown(key, value) && !isSame(value, current[key]) ? [[key, value] as const] : [];
      });
      if (news.length > 0) store.setState(Object.fromEntries(news));
    }
  } finally {
    isShowing = false;
  }
}

/** What was chosen in this browser before the server could keep it. */
function findUnknown(stored: Settings): Settings {
  const unknown: Settings = {};
  for (const { prefix, store } of STORES) {
    const initial = store.getInitialState() as Settings;
    for (const [key, value] of Object.entries(store.getState())) {
      if (!(prefix + key in stored) && !isSame(value, initial[key])) unknown[prefix + key] = value;
    }
  }
  return unknown;
}

async function exchange(): Promise<void> {
  const sent = readUnsent();
  const hasNews = Object.keys(sent).length > 0;
  // Another tab may have chosen it, and the server may be out of reach.
  show(sent);
  const stored = await (hasNews ? getGateway().saveSettings(sent) : getGateway().loadSettings());
  // The user may have changed something again while it was sent.
  const changed = Object.entries(readUnsent()).filter(
    ([name, value]) => !isSame(value, sent[name]),
  );
  const unsent = { ...findUnknown(stored), ...Object.fromEntries(changed) };
  writeUnsent(unsent);
  show({ ...stored, ...unsent });
  if (Object.keys(unsent).length > 0) isWanted = true;
}

let isStarted = false;
let isRunning = false;
let isWanted = false;
/** One at a time, so that an earlier choice never arrives after a later one. */
export async function exchangeNow(): Promise<void> {
  isWanted = isStarted;
  if (isRunning) return;
  isRunning = true;
  try {
    while (isWanted) {
      isWanted = false;
      await exchange();
    }
  } catch (error) {
    // Nothing depends on it, and it is tried again the next time.
    console.warn(error);
  }
  isRunning = false;
}

for (const { prefix, store } of STORES) {
  store.subscribe((state, previous) => {
    if (isShowing) return;
    const changes = Object.entries(state).filter(
      ([key, value]) => !isSame(value, (previous as Settings)[key]),
    );
    if (changes.length === 0) return;
    const named = changes.map(([key, value]) => [prefix + key, value] as const);
    writeUnsent({ ...readUnsent(), ...Object.fromEntries(named) });
    void exchangeNow();
  });
}

/** Call once when the app starts. It does not have to be waited for. */
export function startSettings(): void {
  isStarted = true;
  void exchangeNow();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void exchangeNow();
  });
  window.addEventListener('focus', () => void exchangeNow());
  window.addEventListener('online', () => void exchangeNow());
}

/** All settings, including those that the server does not know yet. */
export const currentSettings = async (): Promise<Settings> => ({
  ...(await getGateway().loadSettings()),
  ...readUnsent(),
});

/** Brings back the settings of a backup. Those that it does not name stay as they are. */
export function restoreSettings(settings: Settings): void {
  writeUnsent({ ...readUnsent(), ...settings });
  show(settings);
}
