import {
  canCleanUp,
  deleteUnusedContent,
  emptySnapshot,
  findUnusedContent,
  replaceWorkspace,
  useEntities,
  type WorkspaceSnapshot,
} from '@/data';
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
  const concepts = useEntities((state) => state.concepts.size);
  const relationships = useEntities((state) => state.relationships.size);
  const questions = useEntities((state) => state.questions.size);
  const boards = useEntities((state) => state.boards.size);
  const explainRefusal = () =>
    toast({
      title: 'Not possible at the moment',
      description: 'Close all other HaoStudy tabs, reload this one, and try again.',
    });

  const cleanUp = async () => {
    if (!(await canCleanUp())) {
      explainRefusal();
      return;
    }
    const unused = await findUnusedContent();
    const { documentIds, drawingIds, attachmentIds } = unused;
    if (documentIds.length + drawingIds.length + attachmentIds.length === 0) {
      toast({ title: 'There is nothing to clean up' });
      return;
    }
    const confirmed = await confirm({
      title: `Delete ${plural(documentIds.length, 'unused document')}, ${plural(drawingIds.length, 'drawing')} and ${plural(attachmentIds.length, 'file')}?`,
      description:
        'They belonged to concepts, questions, drawings or images that were deleted. This cannot be undone.',
      confirmLabel: 'Delete them',
      danger: true,
    });
    if (!confirmed) return;
    if (await deleteUnusedContent(unused)) toast({ title: 'Cleaned up' });
    else explainRefusal();
  };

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
        label="Unused documents and files"
        description="Deleting a concept keeps its document, so that it can be undone."
      >
        <Button
          onClick={() =>
            void cleanUp().catch((error: unknown) =>
              toast({ title: 'Cleaning up failed', description: reasonOf(error) }),
            )
          }
        >
          Clean up…
        </Button>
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
