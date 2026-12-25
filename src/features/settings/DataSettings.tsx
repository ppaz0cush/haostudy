import { useEffect, useState } from 'react';
import {
  canCleanUp,
  deleteUnusedContent,
  emptySnapshot,
  findUnusedContent,
  replaceWorkspace,
  useEntities,
  type WorkspaceSnapshot,
} from '@/data';
import { formatBytes, plural } from '@/shared/lib/format';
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
  const [usage, setUsage] = useState<number>();
  useEffect(() => {
    void navigator.storage?.estimate?.().then((estimate) => setUsage(estimate.usage));
  }, []);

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
      description="Everything is stored in this browser, on this computer. Nothing is sent anywhere, unless you allow AI access."
    >
      <SettingRow
        label="Content"
        description={`${plural(concepts, 'concept')}, ${plural(relationships, 'connection')}, ${plural(questions, 'question')}, ${plural(boards, 'board')}`}
      >
        {usage !== undefined && <span className="text-fg-muted">{formatBytes(usage)}</span>}
      </SettingRow>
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
      <ProtectionSetting />
    </SettingGroup>
  );
}

/** Browsers decide on their own whether data may be deleted when the disk is almost full. */
function ProtectionSetting() {
  const [isProtected, setIsProtected] = useState<boolean>();
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setIsProtected);
  }, []);
  if (isProtected === undefined) return null;

  const protect = async () => {
    const isGranted = await navigator.storage.persist();
    setIsProtected(isGranted);
    if (isGranted) return;
    toast({
      title: 'The browser refused',
      description: 'Bookmark this page, or use it for some time, and try again.',
    });
  };
  return (
    <SettingRow
      label="Protection from automatic deletion"
      description={
        isProtected
          ? 'The browser keeps this data until you delete it.'
          : 'The browser may delete this data when the disk is almost full. Download backups regularly.'
      }
    >
      {isProtected ? (
        <span className="text-fg-muted">On</span>
      ) : (
        <Button onClick={() => void protect()}>Turn on</Button>
      )}
    </SettingRow>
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
