import { vi } from 'vitest';
import { STARTING_RECORDS } from '@/domain';
import type { StorageChange, UnsavedChange } from './gateway/types';
import type { CopyStore, WorkspaceCopy } from './server/copy';
import { outsideOfTime } from './testing-clock';
import {
  computerWith,
  createTab,
  currentTab,
  endTab,
  onNoComputer,
  releaseLocks,
  resetComputers,
  runIn,
  within,
} from './testing-computer';
import { connect, resetServer, type Network } from './testing-server';

/** For tests that need several browser tabs, or the same tab before and after a restart. */
const openTabs: { close: () => void }[] = [];

/** What a computer remembers of the workspace. */
export const copyOn = (on: number): CopyStore => {
  const computer = computerWith(on);
  return {
    read: async () => JSON.parse(computer.copy ?? 'null') as WorkspaceCopy | null,
    write: async (copy) => void (computer.copy = JSON.stringify(copy)),
    remove: async () => void (computer.copy = null),
  };
};

/**
 * Call before each test. The server has one workspace without content then, with the types and kinds of line that everybody begins with, and all computers are new. Tabs on the same one share
 * localStorage, files and locks, as they do in a browser.
 */
export async function resetBrowser(): Promise<void> {
  // Nothing ends the tabs of the test before. Those that cannot save would try again during this one.
  for (const tab of openTabs.splice(0)) tab.close();
  vi.restoreAllMocks();
  // Lost connections are what these tests are about. DEBUG=1 shows what is reported about them.
  if (!process.env.DEBUG) {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  }
  resetComputers();
  await resetServer();
  const { gateway, emptySnapshot } = await openTab();
  const { relationshipTypes, fields, choices } = STARTING_RECORDS.tech;
  await gateway.replaceAll(
    emptySnapshot({
      relationshipTypes: [...relationshipTypes],
      fields: [...fields],
      choices: [...choices],
    }),
  );
  // What the database has begun with is nothing that a test has put aside.
  for (const { id } of (await gateway.loadWorkspace())!.kept) await gateway.deleteKept(id);
}

/** The app with a state of its own. One module after the other, so that they always start in the same order. */
async function importApp() {
  vi.resetModules();
  return {
    ...(await import('./index')),
    ...(await import('./testing')),
    ...(await import('./snapshot')),
    ...(await import('./sync')),
    ...(await import('./leads')),
    ...(await import('@/shared/lib/waiting-input')),
    journal: (await import('./persistence')).journal,
    createConnection: (await import('./server/connection')).createConnection,
  };
}
let latestImport: Promise<unknown> = Promise.resolve();

/** A freshly opened tab: new module state, same browser storage. */
export async function openTab(network?: Network) {
  // Two tabs that open at the same time would share some of the modules.
  const imported = latestImport.then(importApp, importApp);
  latestImport = imported;
  const { journal, createConnection, ...modules } = await outsideOfTime(() => imported);
  const { createServerGateway } = modules;
  /** Goes past everything that a test does to the network. */
  const direct = createServerGateway(connect(createConnection));
  await direct.loadWorkspace();
  return {
    ...modules,
    journal,
    createConnection,
    gateway: direct,
    /** The gateway for the app itself. */
    disturbed: createServerGateway(
      connect(createConnection, network),
      copyOn(currentTab().computer.number),
    ),
  };
}

/** Opens the app in a tab. `control` breaks or delays its connection. */
export async function openApp({
  on = 1,
  startsLater = false,
  ...settings
}: Partial<Network> & {
  /** Which computer. */
  on?: number;
  /** The test calls `startWorkspace(app.disturbed)` itself. */
  startsLater?: boolean;
} = {}) {
  const control: Network = {
    isOffline: false,
    losesAnswers: false,
    fail: false,
    gate: null,
    latency: 0,
    ...settings,
  };
  const place = createTab(computerWith(on));
  const tab = await runIn(place, async () => {
    const opened = await openTab(control);
    if (!startsLater) await opened.startWorkspace(opened.disturbed);
    return opened;
  });
  const app = {
    ...within(place, tab),
    place,
    control,
    bringBackLatest: () => app.bringBackWorkspace(app.useKeptWorkspaces.getState().kept[0]!.id),
    /** Returns everything that waits to be saved, with edits that were overruled. Only for a tab that ends now. */
    stopSaving() {
      let work: { changes: readonly UnsavedChange[]; lost: readonly UnsavedChange[] } | undefined;
      tab.journal.write = (changes, lost = []) => {
        work ??= { changes, lost };
        return false;
      };
      tab.persistence.secure();
      return work!;
    },
    /**
     * Ends the tab without any warning, as a crash does. What it has not written down is lost. A browser can take a
     * moment to give back what the tab had reserved.
     */
    close(delay = 0) {
      endTab(place);
      control.isOffline = true;
      control.gate = null;
      void tab.persistence.pause();
      // It lives on in this process, and one of its timers may run during the next test.
      tab.journal.write = () => false;
      if (delay > 0) onNoComputer(() => setTimeout(() => releaseLocks(place), delay));
      else releaseLocks(place);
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
