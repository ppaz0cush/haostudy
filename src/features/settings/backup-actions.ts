import { createBackup, createBackupOfKept } from '@/data';
import type { Id } from '@/domain';
import { downloadFile } from '@/shared/lib/download';
import { plural } from '@/shared/lib/format';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { useLastBackup } from './last-backup';

export const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** "One image" is worth a few words, two hundred are not. */
export const describeMissing = (names: readonly string[]): string =>
  `${plural(names.length, 'image or file', 'images or files')} (${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''})`;

/** Creates a backup, and says so when it cannot be relied on. */
export async function downloadBackup(): Promise<void> {
  try {
    const { file, at, problem, missingFiles } = await createBackup();
    if (problem) {
      const isWanted = await confirm({
        title: 'This backup could not be restored',
        description: `Every backup is tried before you get it, and this one failed. ${problem}. Your data in the app is not affected. Download the backup anyway, and have the problem repaired before you rely on it.`,
        confirmLabel: 'Download anyway',
      });
      if (isWanted) downloadFile(file, 'haostudy-backup', 'zip');
      return;
    }
    downloadFile(file, 'haostudy-backup', 'zip');
    useLastBackup.setState({ at, changedSince: null });
    if (missingFiles.length === 0) return;
    toast({
      title: 'The backup is not complete',
      description: `This browser cannot read ${describeMissing(missingFiles)} any more. Everything else is in it.`,
    });
  } catch (error) {
    toast({ title: 'The backup could not be created', description: reasonOf(error) });
  }
}

export async function downloadEarlierData(keptId: Id): Promise<void> {
  try {
    downloadFile(await createBackupOfKept(keptId), 'haostudy-earlier-data', 'zip');
  } catch (error) {
    toast({ title: 'The earlier data could not be downloaded', description: reasonOf(error) });
  }
}
