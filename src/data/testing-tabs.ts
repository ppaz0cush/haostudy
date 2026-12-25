import 'fake-indexeddb/auto';
import { vi } from 'vitest';
import type { DataGateway } from './gateway/types';

/** For tests that need several browser tabs, or the same tab before and after a restart. */
let database = 0;
export const nextDatabase = (): string => `test-${++database}`;

const { BroadcastChannel: Channel } = globalThis;
let browser = 0;
const openTabs: { persistence: { pause: () => Promise<void> } }[] = [];

/** Call before each test. Tabs share localStorage and databases, as they do in a browser. */
export function resetBrowser(): void {
  // Nothing ends the tabs of the test before. Those that cannot save would try again during this one
  // and leave their recovery copies here, and their last messages may still be on the way.
  for (const { persistence } of openTabs.splice(0)) void persistence.pause();
  const profile = ++browser;
  vi.restoreAllMocks();
  localStorage.clear();
  vi.stubGlobal(
    'BroadcastChannel',
    class extends Channel {
      constructor(name: string) {
        super(`${name}-${profile}`);
      }
    },
  );
  vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' });
  vi.stubGlobal('window', {
    addEventListener: () => {},
    location: { reload: () => {} },
    localStorage,
  });
  const held: { name: string }[] = [];
  type Granted = (lock: object | null) => unknown;
  const request = async (name: string, options: { ifAvailable?: boolean }, callback: Granted) => {
    if (options.ifAvailable && held.some((lock) => lock.name === name)) return callback(null);
    const lock = { name };
    held.push(lock);
    await callback(lock);
    held.splice(held.indexOf(lock), 1);
  };
  vi.stubGlobal('navigator', { locks: { request, query: async () => ({ held }) } });
}

/** A freshly opened tab: new module state, same browser storage. */
export async function openTab() {
  vi.resetModules();
  const [data, testing, snapshot, sync, { createIndexedDbGateway }] = await Promise.all([
    import('./index'),
    import('./testing'),
    import('./snapshot'),
    import('./tab-sync'),
    import('./gateway/indexeddb'),
  ]);
  openTabs.push(data);
  return { ...data, ...testing, ...snapshot, ...sync, createIndexedDbGateway };
}

/** Stores a record as it is, which the app would never do. */
export async function damage(name: string, table: string, record: object): Promise<void> {
  const { Dexie } = await import('dexie');
  const db = await new Dexie(name).open();
  await db.table(table).put(record);
  db.close();
}

/** Opens the app in a tab. `control` breaks or delays its writes. */
export async function openApp(name: string, { fail = false } = {}) {
  const tab = await openTab();
  const stored = tab.createIndexedDbGateway({ name });
  const control = { fail, gate: null as Promise<void> | null, latency: 0 };
  /** The way to the storage and back, each. */
  const travel = () => new Promise((resolve) => setTimeout(resolve, control.latency));
  const gateway: DataGateway = {
    ...stored,
    applyChanges: async (changes) => {
      await control.gate;
      if (control.latency > 0) await travel();
      if (control.fail) throw new Error('disk full');
      const saved = await stored.applyChanges(changes);
      if (control.latency > 0) await travel();
      return saved;
    },
  };
  await tab.startWorkspace({ gateway, createInitialWorkspace: async () => tab.emptySnapshot() });
  const bringBackLatest = () =>
    tab.bringBackWorkspace(tab.useKeptWorkspaces.getState().kept[0]!.id);
  return { ...tab, gateway: stored, control, bringBackLatest };
}
