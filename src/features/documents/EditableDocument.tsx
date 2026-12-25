import { lazy, Suspense, useState } from 'react';
import { createDocument, retryDocument, saveDocument, useDocument, useHistoryEpoch } from '@/data';
import { isEmptyDocument, type Id } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { DocumentReader } from './DocumentReader';

const loadEditor = () => import('./SafeEditor');
const SafeEditor = lazy(loadEditor);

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
export function EditableDocument(props: EditableDocumentProps) {
  // After the data was replaced, e.g. by a backup, nothing of the old editor may be left.
  const epoch = useHistoryEpoch((state) => state.epoch);
  return <OpenDocument key={epoch} {...props} />;
}

function OpenDocument({
  ownerId,
  documentId,
  onCreate,
  onEdited,
  placeholder = 'Write something, or press “/” for blocks',
  autoFocus,
}: EditableDocumentProps) {
  const entry = useDocument(documentId);
  // Then the user may be writing already when the document appears, because its first words were
  // written elsewhere. The editor stays whatever happens, and shows the document once it is there.
  const [startedEmpty] = useState(documentId === null);

  if (entry.status === 'loading' && !startedEmpty) return <Loading label="Loading document…" />;
  const failure = documentId && entry.status === 'error' && (
    <EmptyState
      title="The document could not be loaded"
      description={entry.message}
      action={<Button onClick={() => retryDocument(documentId)}>Try again</Button>}
    />
  );
  if (failure && !startedEmpty) return failure;

  const stored = entry.status === 'ready' ? entry.value.blocks : null;
  return (
    <>
      {failure}
      <Suspense
        fallback={stored ? <DocumentReader blocks={stored} className="doc-pending" /> : <Loading />}
      >
        <SafeEditor
          stored={stored}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={(blocks, basedOn) => {
            if (documentId) {
              saveDocument(documentId, blocks, basedOn);
              onEdited?.();
            } else if (!isEmptyDocument(blocks)) {
              onCreate(createDocument(ownerId, blocks, basedOn));
            }
          }}
        />
      </Suspense>
    </>
  );
}
