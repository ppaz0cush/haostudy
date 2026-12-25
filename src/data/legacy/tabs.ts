/** The names that versions until December 2026 used between their tabs. */
const CHANNEL = 'haostudy';
const TAB_LOCK = 'haostudy-tab';
const PATIENCE = 8000;

/**
 * Tabs that still run such a version would go on storing changes in this browser, where nobody looks any more. They
 * are told that their data was replaced: they write down what is not stored yet, and load the new version.
 * Fails when one of them does not react, for example because the browser has frozen it.
 */
export async function closeLegacyTabs(): Promise<void> {
  const isOpen = async () =>
    ((await navigator.locks.query()).held ?? []).some(({ name }) => name === TAB_LOCK);
  if (!(await isOpen())) return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ type: 'replaced', workspaceId: 'moved-to-server' });
  const start = performance.now();
  while (await isOpen()) {
    if (performance.now() - start > PATIENCE) {
      channel.close();
      throw new Error(
        'Another tab still uses the version from before. Close all other HaoStudy tabs and try again',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  channel.close();
}
