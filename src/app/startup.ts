import { createIndexedDbGateway, startWorkspace, withSimulation } from '@/data';
import { confirm } from '@/shared/ui/overlays';

/** Opens the database, fills it on first use, and loads the workspace into memory. */
export async function startApp(): Promise<void> {
  await startWorkspace({
    // Replace this gateway to move the data to a server.
    gateway: withSimulation(createIndexedDbGateway({ onOutdated })),
    previous: createIndexedDbGateway({ name: 'haostudy-previous' }),
    createInitialWorkspace: async () => {
      const { generateMockWorkspace } = await import('@/mock-data/generate');
      return generateMockWorkspace();
    },
  });
  // Asks the browser not to evict the database when disk space runs low.
  void navigator.storage?.persist?.();
}

/** Another tab runs a newer version and has upgraded the database. */
function onOutdated(): void {
  void confirm({
    title: 'HaoStudy was updated',
    description: 'Another tab uses a newer version. Reload this tab to continue working.',
    confirmLabel: 'Reload',
  }).then((confirmed) => {
    if (confirmed) window.location.reload();
  });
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
