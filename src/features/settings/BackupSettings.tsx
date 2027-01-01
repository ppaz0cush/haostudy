import { Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { fitSnapshot, readBackup, useLastBackup } from '@/data';
import type { Space } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { formatDateTime, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { toast } from '@/shared/ui/toast';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { describeMissing, downloadBackup } from './backup-actions';
import { ImportDialog, type ImportPlan } from './ImportDialog';

async function planRestore(file: File): Promise<ImportPlan> {
  const { missingFiles, settings, source, ...backup } = await readBackup(file);
  const { snapshot, repairs } = fitSnapshot(backup);
  const missing =
    missingFiles.length > 0 ? [`The backup lacks ${describeMissing(missingFiles)}`] : [];
  return { snapshot, source, settings, notes: [...missing, ...repairs] };
}

const ABOUT = {
  tech: 'One file with everything in Tech: concepts, pages, drawings, images, folders, results of practice and settings. It is a ZIP archive that you can also open without this app. Life has backups of its own, which you download there.',
  life: 'One file with everything in Life: concepts, pages, drawings, images, folders and settings. It is a ZIP archive that you can also open without this app. Tech has backups of its own, which you download there.',
} as const satisfies Record<Space, string>;

export function BackupSettings() {
  const { at } = useLastBackup();
  const input = useRef<HTMLInputElement>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  // The buttons are not disabled meanwhile: they would lose the focus, and the dialog could not give it back.
  const download = async () => {
    if (isCreating) return;
    setIsCreating(true);
    await downloadBackup();
    setIsCreating(false);
  };
  const read = async (file: File) => {
    if (isReading) return;
    setIsReading(true);
    try {
      setPlan(await planRestore(file));
    } catch (error) {
      toast({ title: 'The backup could not be restored', description: reasonOf(error) });
    }
    setIsReading(false);
  };

  return (
    <SettingGroup title="Backup" description={ABOUT[SPACE]}>
      <SettingRow
        label="Download a backup"
        description={
          at ? `The last backup is from ${formatDateTime(at)}` : 'There is no backup yet.'
        }
      >
        <Button
          icon={Download}
          variant="primary"
          aria-busy={isCreating}
          onClick={() => void download()}
        >
          {isCreating ? 'Preparing…' : 'Download'}
        </Button>
      </SettingRow>
      <SettingRow
        label="Restore a backup"
        description="It takes the place of everything here. What is here now is kept, and you can bring it back."
      >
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
            if (file) void read(file);
          }}
        />
        <Button icon={Upload} aria-busy={isReading} onClick={() => input.current?.click()}>
          {isReading ? 'Checking…' : 'Choose file…'}
        </Button>
        {plan && <ImportDialog plan={plan} onClose={() => setPlan(null)} />}
      </SettingRow>
    </SettingGroup>
  );
}
