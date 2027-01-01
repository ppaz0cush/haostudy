import {
  browserCopy,
  connection,
  createServerGateway,
  readAccount,
  SignedOutError,
  startSettings,
  startWorkspace,
  useAccess,
  useUnreadable,
  watchForChanges,
} from '@/data';
import { GRAPH_FORMAT, MINDMAP_FORMAT } from '@/domain';
import { loadEngine } from '@/features/drawings';
import { downloadUnreadable } from '@/features/settings';
import { SPACE } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { whenIdle } from '@/shared/lib/when-idle';
import { toast } from '@/shared/ui/toast';
import { reportFailures } from './report-failures';

/** What to show first. */
export type StartState =
  | { step: 'opening' }
  | { step: 'ready' }
  | { step: 'sign-in' }
  /** There is no password yet. In production, only the owner's tools can set it. */
  | { step: 'set-up'; isPossible: boolean }
  | { step: 'error'; error: unknown };

const gateway = createServerGateway(connection, browserCopy);

/** Loads the workspace into memory, or finds out what is missing for that. */
export async function startApp(): Promise<StartState> {
  try {
    // Both are there from the beginning (`server/migrations`).
    if (!(await startWorkspace(gateway))) {
      throw new Error(`The workspace “${SPACE}” is missing on the server.`);
    }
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
  reportFailures();
  window.addEventListener('vite:preloadError', () => void askToReload().catch(console.warn));
  return { step: 'ready' };
}

/** Rare: it was written by a newer version, or is damaged. It stays in this browser, and nobody would know otherwise. */
export function announceUnreadable(): void {
  const { count } = useUnreadable.getState();
  if (count === 0) return;
  toast({
    id: 'unreadable',
    title: `${plural(count, 'unsaved change')} in this browser could not be read`,
    description:
      'Nothing was deleted. A newer version of HaoStudy may be able to read it. You can download it, and show it to whoever repairs HaoStudy.',
    action: {
      label: 'Download',
      onClick: () => void downloadUnreadable(),
    },
  });
}

/**
 * Parts of the app are loaded when they are needed. After an update, the old ones are gone from the server. Without a
 * connection they are missing as well, but then a reload would only take away the page.
 */
async function askToReload(): Promise<void> {
  const page = await fetch('/', { cache: 'no-store' });
  const start = document.querySelector('script[type="module"][src]')?.getAttribute('src');
  if (!page.ok || !start || (await page.text()).includes(start)) return;
  useAccess.setState({ problem: 'outdated', isAsking: true });
}

/**
 * Loads the remaining code while the browser is idle, so that later navigation is instant, also without a connection.
 * What fails now is tried again when it is needed.
 */
export function preloadFeatures(): void {
  const load = () =>
    void Promise.allSettled([
      import('@/features/settings/pages'),
      import('@/features/documents').then(({ loadEditor }) => loadEditor()),
      import('./shell/ShortcutsDialog'),
      import('@/features/history/pages'),
      import('@/features/ai-activity/pages'),
      loadEngine(MINDMAP_FORMAT),
      loadEngine(GRAPH_FORMAT),
      import('@/features/tables/pages'),
      import('@/features/concepts/pages'),
      import('@/features/practice/pages'),
      import('@/features/exploration/pages'),
      import('@/features/notes').then(({ loadNoteView }) => loadNoteView()),
    ]);
  whenIdle(load, 4000);
}
