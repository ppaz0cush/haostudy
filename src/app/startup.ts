import {
  browserCopy,
  connection,
  createServerGateway,
  readAccount,
  SignedOutError,
  startSettings,
  startWorkspace,
  useAccess,
  watchForChanges,
  withSimulation,
} from '@/data';

/** What to show first. */
export type StartState =
  | { step: 'opening' }
  | { step: 'ready' }
  /** The server has no data yet. */
  | { step: 'welcome' }
  | { step: 'sign-in' }
  /** There is no password yet. In production, only the owner's tools can set it. */
  | { step: 'set-up'; isPossible: boolean }
  | { step: 'error'; error: unknown };

const gateway = withSimulation(createServerGateway(connection, browserCopy));

/** Loads the workspace into memory, or finds out what is missing for that. */
export async function startApp(): Promise<StartState> {
  try {
    if (!(await startWorkspace(gateway))) return { step: 'welcome' };
  } catch (error) {
    if (!(error instanceof SignedOutError)) return { step: 'error', error };
    // It has a screen of its own at the start.
    useAccess.setState({ problem: null });
    try {
      const { password, canSetUp } = await readAccount();
      return password ? { step: 'sign-in' } : { step: 'set-up', isPossible: canSetUp };
    } catch (reason) {
      return { step: 'error', error: reason };
    }
  }
  watchForChanges();
  startSettings();
  // Parts of the app are loaded when they are needed. After an update, the old ones are gone from the server.
  window.addEventListener('vite:preloadError', () =>
    useAccess.setState({ problem: 'outdated', isAsking: true }),
  );
  return { step: 'ready' };
}

/** Loads the remaining code while the browser is idle, so that later navigation is instant. */
export function preloadFeatures(): void {
  const load = () => {
    void import('@/features/questions/pages');
    void import('@/features/boards/pages');
    void import('@/features/revision/pages');
    void import('@/features/documents').then(({ preloadEditor }) => preloadEditor());
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 4000 });
  else setTimeout(load, 1500);
}
