import { Download, Ellipsis, Trash2 } from 'lucide-react';
import {
  bringBackWorkspace,
  deleteKeptWorkspace,
  useKeptWorkspaces,
  type KeptWorkspace,
} from '@/data';
import { formatDateTime, reasonOf } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { confirm, openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { describeSize, downloadEarlierData } from './backup-actions';
import { KEPT } from './ImportDialog';
import { replaceData } from './replace-data';

const describe = ({ at }: KeptWorkspace): string => `Replaced on ${formatDateTime(at)}`;

async function bringBack(entry: KeptWorkspace): Promise<void> {
  const isConfirmed = await confirm({
    title: 'Bring back this earlier data?',
    description: `${describe(entry)}: ${describeSize(entry.counts)}. ${KEPT}`,
    confirmLabel: 'Bring back',
  });
  if (!isConfirmed) return;
  await replaceData({
    label: 'Bringing back the earlier data',
    failure: 'The data could not be brought back',
    isMeasured: false,
    run: () => bringBackWorkspace(entry.id),
  });
}

async function remove(entry: KeptWorkspace): Promise<void> {
  const isConfirmed = await confirm({
    title: 'Delete this earlier data?',
    description: `${describe(entry)}: ${describeSize(entry.counts)}. This cannot be undone. The current data is not affected.`,
    confirmLabel: 'Delete it',
    danger: true,
  });
  if (!isConfirmed) return;
  try {
    await deleteKeptWorkspace(entry.id);
  } catch (error) {
    toast({ title: 'The earlier data could not be deleted', description: reasonOf(error) });
  }
}

/** Everything that was put aside, latest first. */
export function EarlierData() {
  const { kept } = useKeptWorkspaces();
  if (kept.length === 0) return null;
  return (
    <SettingGroup title="Earlier data" description="Kept when everything was replaced.">
      {kept.map((entry) => (
        <SettingRow key={entry.id} label={describe(entry)} description={describeSize(entry.counts)}>
          <Button onClick={() => void bringBack(entry)}>Bring back…</Button>
          <IconButton
            icon={Ellipsis}
            label={`Actions for the data ${describe(entry).toLowerCase()}`}
            onClick={(event) =>
              openMenu(event.currentTarget, [
                {
                  label: 'Download as backup',
                  icon: Download,
                  onSelect: () => void downloadEarlierData(entry.id),
                },
                { type: 'separator' },
                {
                  label: 'Delete…',
                  icon: Trash2,
                  danger: true,
                  onSelect: () => void remove(entry),
                },
              ])
            }
          />
        </SettingRow>
      ))}
    </SettingGroup>
  );
}
