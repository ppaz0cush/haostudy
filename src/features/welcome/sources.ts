import {
  closeLegacyTabs,
  createWorkspace,
  emptySnapshot,
  fitSnapshot,
  prepareBrowserData,
  readBackup,
  type WorkspaceSnapshot,
} from '@/data';
import { nowIso } from '@/domain';

/** Where the first data can come from. Each one returns what the user should know about it. */
type OnProgress = (done: number) => void;

export async function importFromBrowser(onProgress: OnProgress): Promise<string[]> {
  if (!(await closeLegacyTabs())) {
    throw new Error(
      'Another tab still uses the version from before. Close all other HaoStudy tabs and try again',
    );
  }
  const { snapshot, source, notes } = await prepareBrowserData();
  await createWorkspace(snapshot, { source, onProgress });
  return notes;
}

export async function importBackup(file: File, onProgress: OnProgress): Promise<string[]> {
  const { missingFiles, settings, source, ...backup } = await readBackup(file);
  const { snapshot, repairs } = fitSnapshot(backup);
  await createWorkspace(snapshot, { source, settings, onProgress });
  return [...missingFiles.map((name) => `The backup lacks the file “${name}”`), ...repairs];
}

export async function startEmpty(onProgress: OnProgress): Promise<string[]> {
  const { generateMockWorkspace } = await import('@/mock-data/generate');
  const now = nowIso();
  // The kinds of connection in the demo content are useful for any knowledge.
  const relationshipTypes = generateMockWorkspace().collections.relationshipTypes.map((type) => ({
    ...type,
    createdAt: now,
    updatedAt: now,
  }));
  await createWorkspace(emptySnapshot({ relationshipTypes }), { onProgress });
  return [];
}

export async function loadDemoContent(onProgress: OnProgress): Promise<string[]> {
  const { generateMockWorkspace } = await import('@/mock-data/generate');
  const snapshot: WorkspaceSnapshot = generateMockWorkspace();
  await createWorkspace(snapshot, { source: 'demo', onProgress });
  return [];
}
