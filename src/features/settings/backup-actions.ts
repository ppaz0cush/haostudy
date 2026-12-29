import {
  createBackup,
  createBackupOfKept,
  rescueData,
  useLastBackup,
  useSaveStatus,
  type Backup,
  type KeptWorkspace,
} from '@/data';
import type { Id } from '@/domain';
import { HAS_QUESTIONS, SPACE } from '@/shared/config/space';
import { downloadFile } from '@/shared/lib/download';
import { capitalize, plural, reasonOf } from '@/shared/lib/format';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

const NAME = SPACE === 'draft' ? 'haostudy-draft' : 'haostudy-backup';

export const describeSize = ({ concepts, questions, boards }: KeptWorkspace['counts']): string =>
  [
    plural(concepts, 'concept'),
    ...(HAS_QUESTIONS ? [plural(questions, 'question')] : []),
    plural(boards, 'board'),
  ].join(', ');

/** "One image" is worth a few words, two hundred are not. */
export const describeMissing = (names: readonly string[]): string =>
  `${plural(names.length, 'image or file', 'images or files')} (${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''})`;

/** Hands over a backup, and says so when it cannot be relied on. Returns whether it can. */
async function offer(backup: Backup, name: string): Promise<boolean> {
  const { file, problem, missingFiles } = backup;
  if (problem) {
    const missing =
      missingFiles.length > 0
        ? ` It also lacks ${describeMissing(missingFiles)}, which could not be read.`
        : '';
    const isWanted = await confirm({
      title: 'This backup could not be restored',
      description: `Every backup is tried before you get it, and this one failed. ${problem.replace(/\.$/, '')}.${missing} Your data in the app is not affected. Download the backup anyway, and have the problem repaired before you rely on it.`,
      confirmLabel: 'Download anyway',
    });
    if (isWanted) downloadFile(file, name, 'zip');
    return false;
  }
  downloadFile(file, name, 'zip');
  if (missingFiles.length > 0) {
    toast({
      title: 'The backup is not complete',
      description: `${capitalize(describeMissing(missingFiles))} could not be read. Everything else is in it.`,
    });
  }
  return true;
}

export async function downloadBackup(): Promise<void> {
  try {
    const backup = await createBackup();
    const isReliable = await offer(backup, NAME);
    if (isReliable && SPACE === 'main') {
      useLastBackup.setState({ at: backup.at, changedSince: null });
    }
  } catch (error) {
    if (useSaveStatus.getState().unsaved > 0) return downloadUnsaved(error);
    toast({ title: 'The backup could not be created', description: reasonOf(error) });
  }
}

/** Without the server, there is at least what only this browser has. */
async function downloadUnsaved(reason: unknown): Promise<void> {
  try {
    downloadFile((await rescueData()).file, 'haostudy-unsaved-changes', 'zip');
    toast({
      title: 'Only what is not saved was downloaded',
      description: `${reasonOf(reason)} Keep the file until everything is saved, and download a backup then.`,
    });
  } catch (error) {
    toast({ title: 'Nothing could be downloaded', description: reasonOf(error) });
  }
}

export async function downloadEarlierData(keptId: Id): Promise<void> {
  try {
    await offer(await createBackupOfKept(keptId), `${NAME}-earlier-data`);
  } catch (error) {
    toast({ title: 'The earlier data could not be downloaded', description: reasonOf(error) });
  }
}

/** Data of earlier versions is handed over as it is, whether or not it could be restored. */
export async function downloadBrowserData(
  create: () => Promise<Backup>,
  name: string,
): Promise<void> {
  try {
    const { file, problem, missingFiles } = await create();
    downloadFile(file, name, 'zip');
    const problems = [
      ...(problem ? [problem] : []),
      ...(missingFiles.length > 0
        ? [`The browser could not read ${describeMissing(missingFiles)}`]
        : []),
    ];
    if (problems.length === 0) return;
    toast({
      title: 'The download is not complete',
      description: `${problems.join('. ')}. Everything else is in it.`,
    });
  } catch (error) {
    toast({ title: 'The data could not be downloaded', description: reasonOf(error) });
  }
}
