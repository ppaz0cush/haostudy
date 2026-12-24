import { lazy, Suspense, useState } from 'react';
import { createDocument, retryDocument, saveDocument, useDocument, useHistoryEpoch } from '@/data';
import { isEmptyDocument, type DocBlock, type Id } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { DocumentReader } from './DocumentReader';

const loadEditor = () => import('./BlockEditor');
const BlockEditor = lazy(loadEditor);

/** Fetches the editor's code ahead of time, so opening the first document is fast. */
export const preloadEditor = (): void => void loadEditor();

interface EditableDocumentProps {
  /** The concept or question that the document belongs to. */
  ownerId: Id;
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
  // The editor must stay mounted when its own first edit turns "no document" into a document. A
  // document that was created elsewhere is loaded like any other.
  const [ownId, setOwnId] = useState<Id | null>(null);
  const epoch = useHistoryEpoch((state) => state.epoch);
  return documentId && documentId !== ownId ? (
    <StoredDocument key={epoch} id={documentId} {...props} />
  ) : (
    <NewDocument key={epoch} id={ownId} onIdChange={setOwnId} {...props} />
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
  const blocks = entry.status === 'ready' ? entry.value.blocks : NO_BLOCKS;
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

const NO_BLOCKS: readonly DocBlock[] = [];

interface NewDocumentProps extends EditorProps {
  /** Set as soon as the first edit has created the document. */
  id: Id | null;
  onIdChange: (id: Id) => void;
}

function NewDocument({
  id,
  onIdChange,
  ownerId,
  onCreate,
  onEdited,
  placeholder = DEFAULT_PLACEHOLDER,
  autoFocus,
}: NewDocumentProps) {
  const entry = useDocument(id);
  const document = entry.status === 'ready' ? entry : null;
  return (
    <Suspense fallback={<Loading />}>
      <BlockEditor
        initialBlocks={document?.value.blocks ?? NO_BLOCKS}
        externalRevision={document?.externalRevision ?? 0}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(blocks) => {
          if (id) {
            saveDocument(id, blocks);
            onEdited?.();
          } else if (!isEmptyDocument(blocks)) {
            const newId = createDocument(ownerId, blocks);
            onIdChange(newId);
            onCreate(newId);
          }
        }}
      />
    </Suspense>
  );
}
