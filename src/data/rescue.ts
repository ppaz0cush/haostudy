import { currentSchemaVersion } from '@/contract';
import { tryToRestore, writeBackup, type Backup } from './backup';
import { getGateway, journal } from './persistence';
import { currentSettings } from './settings';
import { emptySnapshot } from './snapshot';

/**
 * Everything on the server as a backup file, for when the app cannot start or breaks. It comes with the unsaved
 * changes in this browser exactly as they were written, because combining them may be what does not work.
 */
export async function rescueData(): Promise<Backup> {
  const unsaved = journal.readRaw().map(({ text }, index) => ({
    path: `unsaved/${index + 1}.json`,
    content: new Blob([text]),
  }));
  const problems: string[] = [];
  const { missingFiles: missing, ...snapshot } = await getGateway()
    .exportAll()
    .catch((error: unknown) => {
      if (unsaved.length === 0) throw error;
      problems.push(
        `Only the changes that this browser could not save are in it (${error instanceof Error ? error.message : String(error)})`,
      );
      return { ...emptySnapshot(), missingFiles: [] };
    });
  const settings = await currentSettings().catch(() => ({}));
  const content = { ...snapshot, settings };
  const { file, missingFiles } = await writeBackup(content, currentSchemaVersion(), unsaved);
  problems.push(...(await tryToRestore(file)).problems);
  return {
    file,
    problem: problems.join('. ') || null,
    missingFiles: [...missing, ...missingFiles],
  };
}
