import 'fake-indexeddb/auto';
import { vi } from 'vitest';
import type { DataGateway } from './gateway/types';

/** For tests that need several browser tabs, or the same tab before and after a restart. */
let database = 0;
export const nextDatabase = (): string => `test-${++database}`;

/** Call before each test. Tabs share localStorage and databases, as they do in a browser. */
export function resetBrowser(): void {
  localStorage.clear();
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
  return { ...data, ...testing, ...snapshot, ...sync, createIndexedDbGateway };
}

/** Opens the app in a tab. `control` breaks or delays its writes. */
export async function openApp(name: string, { fail = false } = {}) {
  const tab = await openTab();
  const stored = tab.createIndexedDbGateway({ name });
  const control = { fail, gate: null as Promise<void> | null };
  const gateway: DataGateway = {
    ...stored,
    applyChanges: async (changes) => {
      await control.gate;
      if (control.fail) throw new Error('disk full');
      return stored.applyChanges(changes);
    },
  };
  await tab.startWorkspace({ gateway, createInitialWorkspace: async () => tab.emptySnapshot() });
  return { ...tab, gateway: stored, control };
}
