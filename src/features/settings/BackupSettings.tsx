import { Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { fitSnapshot, readBackup, replaceWorkspace, type KeptWorkspace } from '@/data';
import { formatDateTime, plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { describeMissing, downloadBackup, reasonOf } from './backup-actions';
import { useLastBackup } from './last-backup';
import { SettingGroup, SettingRow } from './SettingRow';

export const KEPT = 'The current data is kept, and you can bring it back here afterwards.';

export const describeSize = ({ concepts, questions, boards }: KeptWorkspace['counts']): string =>
  [plural(concepts, 'concept'), plural(questions, 'question'), plural(boards, 'board')].join(', ');

async function restore(file: File): Promise<void> {
  try {
    const { missingFiles, ...backup } = await readBackup(file);
    const { snapshot, repairs } = fitSnapshot(backup);
    const { concepts, questions, boards } = snapshot.collections;
    const size = describeSize({
      concepts: concepts.length,
      questions: questions.length,
      boards: boards.length,
    });
    const missing = missingFiles.length > 0 ? ` It lacks ${describeMissing(missingFiles)}.` : '';
    const corrected =
      repairs.length > 0
        ? ` Some of it does not fit together and will be corrected: ${repairs.join('; ')}.`
        : '';
    const isConfirmed = await confirm({
      title: 'Replace everything with this backup?',
      description: `It contains ${size}.${missing}${corrected} ${KEPT}`,
      confirmLabel: 'Restore backup',
    });
    if (isConfirmed) await replaceWorkspace(snapshot, { source: `backup:${file.name}` });
  } catch (error) {
    toast({ title: 'The backup could not be restored', description: reasonOf(error) });
  }
}

export function BackupSettings() {
  const { at } = useLastBackup();
  const input = useRef<HTMLInputElement>(null);
  const [isCreating, setIsCreating] = useState(false);
  const download = async () => {
    setIsCreating(true);
    await downloadBackup();
    setIsCreating(false);
  };

  return (
    <SettingGroup
      title="Backup"
      description="One file with everything: concepts, documents, drawings, images, questions, reviews and boards. It is a ZIP archive that you can also open without this app."
    >
      <SettingRow
        label="Download a backup"
        description={at ? `Last downloaded ${formatDateTime(at)}` : 'No backup was downloaded yet.'}
      >
        <Button
          icon={Download}
          variant="primary"
          disabled={isCreating}
          onClick={() => void download()}
        >
          {isCreating ? 'Preparing…' : 'Download'}
        </Button>
      </SettingRow>
      <SettingRow label="Restore a backup" description="Works with backups of older versions, too.">
        <input
          ref={input}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          aria-label="Backup file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Allows choosing the same file again.
            event.target.value = '';
            if (file) void restore(file);
          }}
        />
        <Button icon={Upload} onClick={() => input.current?.click()}>
          Choose file…
        </Button>
      </SettingRow>
    </SettingGroup>
  );
}
