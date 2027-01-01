import { useNavigate } from 'react-router';
import { replaceWorkspace, startingSnapshot, useEntities, type WorkspaceSnapshot } from '@/data';
import { routes } from '@/navigation';
import { HAS_BOARDS, HAS_QUESTIONS, IS_NEW, IS_WIKI, SPACE } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { BackupSettings } from './BackupSettings';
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
      {/* Draft is emptied with “Clean up”. */}
      {SPACE === 'main' && <ReplaceSettings />}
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
      description="Everything is stored on the server of this app. Only you can read it, with your password, and whoever you have let in under AI access."
    >
      <SettingRow
        label="Content"
        description={[
          plural(concepts, IS_WIKI ? 'wiki' : 'concept'),
          ...(IS_WIKI ? [] : [plural(relationships, 'connection')]),
          ...(HAS_QUESTIONS ? [plural(questions, 'question')] : []),
          ...(HAS_BOARDS ? [plural(boards, 'board')] : []),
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

async function createDemoWorkspace(): Promise<WorkspaceSnapshot> {
  if (SPACE === 'tech' || SPACE === 'life') {
    const { generateExample } = await import('@/mock-data/example/generate-example');
    return generateExample(SPACE);
  }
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
        description={
          IS_NEW
            ? 'Invented concepts with their folders, fields, drawings and notes, for looking around.'
            : 'Several hundred concepts and questions about software engineering, for looking around.'
        }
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
        description="For starting with your own knowledge. The kinds of connection are kept, and the templates are those from the beginning."
      >
        <Button
          onClick={() =>
            void startOver({
              title: 'Start with an empty workspace?',
              confirmLabel: 'Start empty',
              progress: 'Preparing',
              load: () => startingSnapshot([...useEntities.getState().relationshipTypes.values()]),
            })
          }
        >
          Start empty…
        </Button>
      </SettingRow>
    </SettingGroup>
  );
}
