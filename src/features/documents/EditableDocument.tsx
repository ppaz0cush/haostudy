import { lazy, Suspense, useState } from 'react';
import { createDocument, retryDocument, saveDocument, useDocument } from '@/data';
import { isEmptyDocument, type DocBlock, type Id } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { DocumentReader } from './DocumentReader';

const loadEditor = () => import('./BlockEditor');
const BlockEditor = lazy(loadEditor);

/** Fetches the editor's code ahead of time, so opening the first document is fast. */
export const preloadEditor = (): void => void loadEditor();

interface EditableDocumentProps {
  /** Null when nothing has been written yet. The document is created with the first edit. */
  documentId: Id | null;
  onCreate: (documentId: Id) => void;
  /** Called after each change, e.g. to update the owner's modification date. */
  onEdited?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}

/** Give it a `key` with the owner's id, because the editor keeps its own state. */
export function EditableDocument({ documentId, ...props }: EditableDocumentProps) {
  // The editor must stay mounted when its first edit turns "no document" into a document.
  const [initialId] = useState(documentId);
  return initialId ? (
    <StoredDocument id={initialId} {...props} />
  ) : (
    <NewDocument createdId={documentId} {...props} />
  );
}

type EditorProps = Omit<EditableDocumentProps, 'documentId'>;

const DEFAULT_PLACEHOLDER = 'Write something, or press “/” for blocks';

function StoredDocument({
  id,
  onEdited,
  placeholder = DEFAULT_PLACEHOLDER,
  autoFocus,
}: EditorProps & { id: Id }) {
  const entry = useDocument(id);
  if (entry.status === 'loading') return <Loading label="Loading document…" />;
  if (entry.status === 'error') {
    return (
      <EmptyState
        title="The document could not be loaded"
        description={entry.message}
        action={<Button onClick={() => retryDocument(id)}>Try again</Button>}
      />
    );
  }
  const blocks = entry.status === 'ready' ? entry.document.blocks : [];
  return (
    <Suspense fallback={<DocumentReader blocks={blocks} className="doc-pending" />}>
      <BlockEditor
        initialBlocks={blocks}
        externalRevision={entry.status === 'ready' ? entry.externalRevision : 0}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(next) => {
          saveDocument(id, next);
          onEdited?.();
        }}
      />
    </Suspense>
  );
}

const NO_BLOCKS: DocBlock[] = [];

function NewDocument({
  createdId,
  onCreate,
  onEdited,
  placeholder = DEFAULT_PLACEHOLDER,
  autoFocus,
}: EditorProps & { createdId: Id | null }) {
  const [ownId, setOwnId] = useState<Id | null>(null);
  const id = createdId ?? ownId;
  return (
    <Suspense fallback={<Loading />}>
      <BlockEditor
        initialBlocks={NO_BLOCKS}
        externalRevision={0}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(blocks) => {
          if (id) {
            saveDocument(id, blocks);
            onEdited?.();
          } else if (!isEmptyDocument(blocks)) {
            const newId = createDocument(blocks);
            setOwnId(newId);
            onCreate(newId);
          }
        }}
      />
    </Suspense>
  );
}
