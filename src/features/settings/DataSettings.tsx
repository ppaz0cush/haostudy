import { Download, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  bringBackPreviousWorkspace,
  canCleanUp,
  createBackup,
  deleteUnusedContent,
  emptySnapshot,
  findUnusedContent,
  readBackup,
  replaceWorkspace,
  useEntities,
  useReplacedAt,
  type WorkspaceSnapshot,
} from '@/data';
import { downloadFile } from '@/shared/lib/download';
import { formatBytes, formatDateTime, plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { useLastBackup } from './last-backup';
import { SettingGroup, SettingRow } from './SettingRow';

const KEPT = 'The current data is kept aside, and you can bring it back here afterwards.';

function describeSize({ concepts, questions, boards }: WorkspaceSnapshot['collections']): string {
  return [
    plural(concepts.length, 'concept'),
    plural(questions.length, 'question'),
    plural(boards.length, 'board'),
  ].join(', ');
}

export function DataSettings() {
  return (
    <>
      <StorageSettings />
      <BackupSettings />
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
        <Button onClick={() => void cleanUp()}>Clean up…</Button>
      </SettingRow>
    </SettingGroup>
  );
}

function BackupSettings() {
  const { at } = useLastBackup();
  const input = useRef<HTMLInputElement>(null);

  const download = async () => {
    downloadFile(await createBackup(), 'haostudy-backup');
    useLastBackup.setState({ at: new Date().toISOString() });
  };

  const restore = async (file: File) => {
    try {
      const snapshot = await readBackup(file);
      const confirmed = await confirm({
        title: 'Replace everything with this backup?',
        description: `It contains ${describeSize(snapshot.collections)}. ${KEPT}`,
        confirmLabel: 'Restore backup',
      });
      if (confirmed) await replaceWorkspace(snapshot);
    } catch (error) {
      toast({
        title: 'The backup could not be restored',
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  return (
    <SettingGroup
      title="Backup"
      description="One file with everything: concepts, documents, drawings, images, questions, reviews and boards."
    >
      <SettingRow
        label="Download a backup"
        description={at ? `Last downloaded ${formatDateTime(at)}` : 'No backup was downloaded yet.'}
      >
        <Button icon={Download} variant="primary" onClick={() => void download()}>
          Download
        </Button>
      </SettingRow>
      <SettingRow label="Restore a backup" description="Works with backups of older versions, too.">
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Backup file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Allows choosing the same file again.
            event.target.value = '';
            if (file) void restore(file);
          }}
        />
        <Button icon={Upload} onClick={() => input.current?.click()}>
          Choose file…
        </Button>
      </SettingRow>
    </SettingGroup>
  );
}

async function createDemoWorkspace(): Promise<WorkspaceSnapshot> {
  const { generateMockWorkspace } = await import('@/mock-data/generate');
  return generateMockWorkspace();
}

function ReplaceSettings() {
  const { at } = useReplacedAt();

  const replace = async (
    title: string,
    confirmLabel: string,
    load: () => Promise<WorkspaceSnapshot>,
  ) => {
    if (await confirm({ title, description: KEPT, confirmLabel, danger: true })) {
      await replaceWorkspace(await load());
    }
  };

  return (
    <SettingGroup title="Start over">
      {at && (
        <SettingRow
          label="Previous data"
          description={`Replaced on ${formatDateTime(at)}. Bringing it back puts the current data aside.`}
        >
          <Button
            onClick={() =>
              void confirm({
                title: 'Bring back the previous data?',
                description: KEPT,
                confirmLabel: 'Bring back',
              }).then((confirmed) => (confirmed ? bringBackPreviousWorkspace() : undefined))
            }
          >
            Bring back…
          </Button>
        </SettingRow>
      )}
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
              Promise.resolve(
                emptySnapshot({
                  relationshipTypes: [...useEntities.getState().relationshipTypes.values()],
                }),
              ),
            )
          }
        >
          Start empty…
        </Button>
      </SettingRow>
    </SettingGroup>
  );
}
