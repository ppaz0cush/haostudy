import { useNavigate } from 'react-router';
import { useEntities } from '@/data';
import { routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { BackupSettings } from './BackupSettings';
import { EarlierData } from './EarlierData';
import { StorageUseRows } from './StorageUse';

export function DataSettings() {
  return (
    <>
      <StorageSettings />
      <BackupSettings />
      <EarlierData />
    </>
  );
}

function StorageSettings() {
  const navigate = useNavigate();
  const concepts = useEntities((state) => state.concepts.size);
  const relationships = useEntities((state) => state.relationships.size);
  const folders = useEntities((state) => state.folders.size);

  return (
    <SettingGroup
      title="Storage"
      description="Everything is stored on the server of this app. Only you can read it, with your password, and whoever you have let in under AI access."
    >
      <SettingRow
        label="Content"
        description={[
          plural(concepts, 'concept'),
          plural(relationships, 'line'),
          plural(folders, 'folder'),
        ].join(', ')}
      />
      <StorageUseRows />
      <SettingRow
        label="Trash"
        description="What you have deleted stays there until you delete it for good."
      >
        <Button onClick={() => void navigate(routes.trash)}>Open trash</Button>
      </SettingRow>
    </SettingGroup>
  );
}
