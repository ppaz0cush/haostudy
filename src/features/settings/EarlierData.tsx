import { Download, Ellipsis, Trash2 } from 'lucide-react';
import {
  bringBackWorkspace,
  deleteKeptWorkspace,
  useKeptWorkspaces,
  type KeptWorkspace,
} from '@/data';
import { formatDateTime } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { confirm, openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { downloadEarlierData, reasonOf } from './backup-actions';
import { describeSize, KEPT } from './BackupSettings';
import { SettingGroup, SettingRow } from './SettingRow';

const describe = ({ reason, at }: KeptWorkspace): string =>
  `${reason === 'replaced' ? 'Replaced on' : 'Before the update on'} ${formatDateTime(at)}`;

async function bringBack(entry: KeptWorkspace): Promise<void> {
  const isConfirmed = await confirm({
    title: 'Bring back this earlier data?',
    description: `${describe(entry)}: ${describeSize(entry.counts)}. ${KEPT}`,
    confirmLabel: 'Bring back',
  });
  if (!isConfirmed) return;
  try {
    await bringBackWorkspace(entry.id);
  } catch (error) {
    toast({ title: 'The data could not be brought back', description: reasonOf(error) });
  }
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
    <SettingGroup
      title="Earlier data"
      description="Kept when everything was replaced, and before updates that changed how the data is stored."
    >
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
