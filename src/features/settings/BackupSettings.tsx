import { Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { fitSnapshot, readBackup, useComputer, useLastBackup } from '@/data';
import type { Space } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { formatDateTime, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { toast } from '@/shared/ui/toast';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { describeMissing, downloadBackup } from './backup-actions';
import { DailyBackup } from './DailyBackup';
import { ImportDialog, type ImportPlan } from './ImportDialog';

async function planRestore(file: File): Promise<ImportPlan> {
  const { missingFiles, settings, source, ...backup } = await readBackup(file);
  const { snapshot, repairs } = fitSnapshot(backup);
  const missing =
    missingFiles.length > 0 ? [`The backup lacks ${describeMissing(missingFiles)}`] : [];
  return { snapshot, source, settings, notes: [...missing, ...repairs] };
}

const ABOUT: Readonly<Record<Space, string>> = {
  main: 'One file with everything: concepts, documents, drawings, images, questions, reviews, boards and settings. It is a ZIP archive that you can also open without this app. Draft and the Wiki have backups of their own, which you download there.',
  draft:
    'One file with everything in Draft: concepts, documents, drawings, images and boards. It is a ZIP archive that you can also open without this app.',
  wiki: 'One file with everything in the Wiki: wikis, documents, drawings and images. It is a ZIP archive that you can also open without this app.',
  tech: 'One file with everything in Tech: concepts, documents, drawings and images. It is a ZIP archive that you can also open without this app.',
  life: 'One file with everything in Life: concepts, documents, drawings and images. It is a ZIP archive that you can also open without this app.',
};

function describeDownload(isMadeDaily: boolean, lastAt: string | null): string {
  if (SPACE === 'draft') return 'The backup of the main workspace does not contain Draft.';
  if (SPACE === 'wiki') return 'The backup of the main workspace does not contain the Wiki.';
  if (SPACE === 'tech') return 'No other backup that you download contains Tech.';
  if (SPACE === 'life') return 'No other backup that you download contains Life.';
  if (isMadeDaily) return 'To keep one yourself, or to move to another computer.';
  return lastAt ? `The last backup is from ${formatDateTime(lastAt)}` : 'There is no backup yet.';
}

export function BackupSettings() {
  const { at } = useLastBackup();
  const isMadeDaily = useComputer(({ status }) => status !== null);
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
      {SPACE === 'main' && <DailyBackup />}
      <SettingRow label="Download a backup" description={describeDownload(isMadeDaily, at)}>
        <Button
          icon={Download}
          variant="primary"
          aria-busy={isCreating}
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
