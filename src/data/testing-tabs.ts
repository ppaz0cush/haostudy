import 'fake-indexeddb/auto';
import { vi } from 'vitest';
import type { StorageChange } from './gateway/types';
import type { CopyStore, WorkspaceCopy } from './server/copy';
import { connect, resetServer, type Network } from './testing-server';

/** For tests that need several browser tabs, or the same tab before and after a restart. */
const { BroadcastChannel: Channel } = globalThis;
let browser = 0;
const openTabs: { close: () => void }[] = [];

interface Lock {
  name: string;
  release: () => void;
}
let locks: Lock[] = [];
/** Tabs on different computers do not hear each other. */
let computer = 1;

/** What each computer remembers of the workspace. It only holds text, like the one of a browser. */
const copies = new Map<number, string>();
export const copyOn = (on: number): CopyStore => ({
  read: async () => JSON.parse(copies.get(on) ?? 'null') as WorkspaceCopy | null,
  write: async (copy) => void copies.set(on, JSON.stringify(copy)),
  remove: async () => void copies.delete(on),
});

/**
 * Call before each test. The server has one empty workspace then. Tabs share localStorage and locks, as they
 * do in a browser.
 */
export async function resetBrowser(): Promise<void> {
  // Nothing ends the tabs of the test before. Those that cannot save would try again during this one.
  for (const tab of openTabs.splice(0)) tab.close();
  const profile = ++browser;
  vi.restoreAllMocks();
  // Lost connections are what these tests are about. DEBUG=1 shows what is reported about them.
  if (!process.env.DEBUG) {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  }
  localStorage.clear();
  copies.clear();
  indexedDB.deleteDatabase('haostudy-unsaved');
  vi.stubGlobal(
    'BroadcastChannel',
    class extends Channel {
      constructor(name: string) {
        super(`${name}-${profile}-${computer}`);
      }
    },
  );
  vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' });
  vi.stubGlobal('window', {
    addEventListener: () => {},
    location: { reload: () => {} },
    localStorage,
  });
  locks = [];
  type Granted = (lock: object | null) => unknown;
  const request = async (name: string, options: { ifAvailable?: boolean }, callback: Granted) => {
    if (options.ifAvailable && locks.some((lock) => lock.name === name)) return callback(null);
    const lock: Lock = { name, release: () => (locks = locks.filter((other) => other !== lock)) };
    locks.push(lock);
    await callback(lock);
    lock.release();
  };
  vi.stubGlobal('navigator', { locks: { request, query: async () => ({ held: locks }) } });
  await resetServer();
  const { gateway, emptySnapshot } = await openTab();
  await gateway.replaceAll(emptySnapshot());
}

/** A freshly opened tab: new module state, same browser storage. */
export async function openTab(network?: Network) {
  vi.resetModules();
  const [data, testing, snapshot, sync, { journal }, { createConnection }] = await Promise.all([
    import('./index'),
    import('./testing'),
    import('./snapshot'),
    import('./sync'),
    import('./persistence'),
    import('./server/connection'),
  ]);
  const { createServerGateway } = data;
  /** Goes past everything that a test does to the network. */
  const direct = createServerGateway(connect(createConnection));
  await direct.loadWorkspace();
  return {
    ...data,
    ...testing,
    ...snapshot,
    ...sync,
    journal,
    createConnection,
    gateway: direct,
    /** The gateway for the app itself. */
    disturbed: createServerGateway(connect(createConnection, network), copyOn(computer)),
  };
}

/** Opens the app in a tab. `control` breaks or delays its connection. */
export async function openApp({
  on = 1,
  ...settings
}: Partial<Network> & { /** Which computer. */ on?: number } = {}) {
  computer = on;
  const control: Network = {
    isOffline: false,
    losesAnswers: false,
    fail: false,
    gate: null,
    latency: 0,
    ...settings,
  };
  const tab = await openTab(control);
  await tab.startWorkspace(tab.disturbed);
  const app = {
    ...tab,
    control,
    bringBackLatest: () => tab.bringBackWorkspace(tab.useKeptWorkspaces.getState().kept[0]!.id),
    /** Ends the tab without any warning, as a crash does. What it has not written down is lost. */
    close() {
      control.isOffline = true;
      control.gate = null;
      void tab.persistence.pause();
      // It lives on in this process, and one of its timers may run during the next test.
      tab.journal.write = () => false;
      for (const lock of locks) if (lock.name === tab.journal.key) lock.release();
    },
  };
  openTabs.push(app);
  return app;
}
export type App = Awaited<ReturnType<typeof openApp>>;

/** Stores something as another computer would, without telling the tabs. */
export async function saveElsewhere(
  { gateway }: Pick<App, 'gateway'>,
  ...changes: StorageChange[]
): Promise<void> {
  const { id: workspaceId, position: since } = (await gateway.loadWorkspace())!;
  const id = crypto.randomUUID();
  const result = await gateway.save({ id, workspaceId, since, changes, lost: [] });
  if (result.type !== 'saved') throw new Error(`Not saved: ${JSON.stringify(result)}`);
}
