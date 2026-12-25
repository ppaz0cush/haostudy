import { useNavigate } from 'react-router';
import { emptySnapshot, replaceWorkspace, useEntities, type WorkspaceSnapshot } from '@/data';
import { routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { BackupSettings } from './BackupSettings';
import { BrowserDataSettings } from './BrowserDataSettings';
import { EarlierData } from './EarlierData';
import { KEPT } from './ImportDialog';
import { replaceData } from './replace-data';
import { StorageUseRows } from './StorageUse';

export function DataSettings() {
  return (
    <>
      <StorageSettings />
      <BackupSettings />
      <EarlierData />
      <BrowserDataSettings />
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

async function createDemoWorkspace(): Promise<WorkspaceSnapshot> {
  const { generateMockWorkspace } = await import('@/mock-data/generate');
  return generateMockWorkspace();
}

interface NewStart {
  title: string;
  confirmLabel: string;
  progress: string;
  source?: string;
  load: () => WorkspaceSnapshot | Promise<WorkspaceSnapshot>;
}

async function startOver({ title, confirmLabel, progress, source, load }: NewStart): Promise<void> {
  if (!(await confirm({ title, description: KEPT, confirmLabel, danger: true }))) return;
  await replaceData({
    label: progress,
    failure: 'The data could not be replaced',
    run: async (onProgress) => replaceWorkspace(await load(), { source, onProgress }),
  });
}

function ReplaceSettings() {
  return (
    <SettingGroup title="Start over">
      <SettingRow
        label="Demo content"
        description="Several hundred concepts and questions about software engineering, for looking around."
      >
        <Button
          onClick={() =>
            void startOver({
              title: 'Replace everything with the demo content?',
              confirmLabel: 'Load demo content',
              progress: 'Preparing the demo content',
              source: 'demo',
              load: createDemoWorkspace,
            })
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
            void startOver({
              title: 'Start with an empty workspace?',
              confirmLabel: 'Start empty',
              progress: 'Preparing',
              load: () =>
                emptySnapshot({
                  relationshipTypes: [...useEntities.getState().relationshipTypes.values()],
                }),
            })
          }
        >
          Start empty…
        </Button>
      </SettingRow>
    </SettingGroup>
  );
}
