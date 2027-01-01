import {
  createBackup,
  createBackupOfKept,
  readUnsavedFromBefore,
  rescueData,
  useLastBackup,
  useSaveStatus,
  type Backup,
  type KeptWorkspace,
} from '@/data';
import type { Id } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { downloadArchive } from '@/shared/lib/download';
import { capitalize, plural, reasonOf } from '@/shared/lib/format';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

const NAME = `haostudy-${SPACE}`;
const UNSAVED = 'haostudy-unsaved-changes';

export const describeSize = ({ concepts, folders }: KeptWorkspace['counts']): string =>
  `${plural(concepts, 'concept')}, ${plural(folders, 'folder')}`;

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
    if (isWanted) downloadArchive(file, name);
    return false;
  }
  downloadArchive(file, name);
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
    if (isReliable) useLastBackup.setState({ at: backup.at, changedSince: null });
  } catch (error) {
    if (useSaveStatus.getState().unsaved > 0) return downloadUnsaved(error);
    toast({ title: 'The backup could not be created', description: reasonOf(error) });
  }
}

/** Without the server, there is at least what only this browser has. */
async function downloadUnsaved(reason: unknown): Promise<void> {
  try {
    downloadArchive((await rescueData()).file, UNSAVED);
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

/** With what is not saved exactly as it was written, although this version could not read it. */
export async function downloadUnreadable(): Promise<void> {
  try {
    const { file, problem, missingFiles } = await rescueData();
    downloadArchive(file, UNSAVED);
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

/** What the app before Tech and Life could not save. Once he has it as a file, it can go. */
export async function offerUnsavedFromBefore(): Promise<void> {
  if (!(await readUnsavedFromBefore())) return;
  toast({
    id: 'from-before',
    title: 'Unsaved changes of the old HaoStudy',
    description:
      'They are still in this browser. This version cannot read them, but you can download them, and then throw them away.',
    action: {
      label: 'Download',
      onClick: () => void handOverFromBefore(),
    },
  });
}

async function handOverFromBefore(): Promise<void> {
  try {
    // Again, because the old app may still be open in another tab.
    const unsaved = await readUnsavedFromBefore();
    if (!unsaved) return;
    downloadArchive(unsaved.file, 'haostudy-before-unsaved-changes');
    const isDone = await confirm({
      title: 'Throw them away in this browser?',
      description: [
        ...(unsaved.missing.length > 0
          ? [
              `The browser could not read ${describeMissing(unsaved.missing)}, so this is not in the file.`,
            ]
          : []),
        'Do that when you have the file, or do not need it. Otherwise you are asked again when HaoStudy is opened next time.',
      ].join(' '),
      confirmLabel: 'Throw away',
      danger: true,
    });
    if (isDone) await unsaved.throwAway();
  } catch (error) {
    toast({ title: 'They could not be downloaded or thrown away', description: reasonOf(error) });
  }
}
