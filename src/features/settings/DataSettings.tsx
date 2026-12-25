import { useNavigate } from 'react-router';
import { emptySnapshot, replaceWorkspace, useEntities, type WorkspaceSnapshot } from '@/data';
import { routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { reasonOf } from './backup-actions';
import { BackupSettings, KEPT } from './BackupSettings';
import { EarlierData } from './EarlierData';
import { SettingGroup, SettingRow } from './SettingRow';

export function DataSettings() {
  return (
    <>
      <StorageSettings />
      <BackupSettings />
      <EarlierData />
      <ReplaceSettings />
    </>
  );
}

function StorageSettings() {
  const navigate = useNavigate();
  const concepts = useEntities((state) => state.concepts.size);
  const relationships = useEntities((state) => state.relationships.size);
  const questions = useEntities((state) => state.questions.size);
  const boards = useEntities((state) => state.boards.size);

  return (
    <SettingGroup
      title="Storage"
      description="Everything is stored on the server of this app. Only you can read it, with your password or a key that you have created."
    >
      <SettingRow
        label="Content"
        description={`${plural(concepts, 'concept')}, ${plural(relationships, 'connection')}, ${plural(questions, 'question')}, ${plural(boards, 'board')}`}
      />
      <SettingRow
        label="Trash"
        description="What you have deleted stays there until you delete it for good."
      >
        <Button onClick={() => void navigate(routes.trash)}>Open trash</Button>
      </SettingRow>
    </SettingGroup>
  );
}

async function createDemoWorkspace(): Promise<WorkspaceSnapshot> {
  const { generateMockWorkspace } = await import('@/mock-data/generate');
  return generateMockWorkspace();
}

async function replace(
  title: string,
  confirmLabel: string,
  load: () => WorkspaceSnapshot | Promise<WorkspaceSnapshot>,
): Promise<void> {
  if (!(await confirm({ title, description: KEPT, confirmLabel, danger: true }))) return;
  try {
    await replaceWorkspace(await load());
  } catch (error) {
    toast({ title: 'The data could not be replaced', description: reasonOf(error) });
  }
}

function ReplaceSettings() {
  return (
    <SettingGroup title="Start over">
      <SettingRow
        label="Demo content"
        description="Generates the example knowledge again, exactly as on the first start."
      >
        <Button
          onClick={() =>
            void replace(
              'Replace everything with the demo content?',
              'Load demo content',
              createDemoWorkspace,
            )
          }
        >
          Load demo content…
        </Button>
      </SettingRow>
      <SettingRow
        label="Empty workspace"
        description="For starting with your own knowledge. The kinds of connection are kept."
      >
        <Button
          onClick={() =>
            void replace('Start with an empty workspace?', 'Start empty', () =>
              emptySnapshot({
                relationshipTypes: [...useEntities.getState().relationshipTypes.values()],
              }),
            )
          }
        >
          Start empty…
        </Button>
      </SettingRow>
    </SettingGroup>
  );
}
