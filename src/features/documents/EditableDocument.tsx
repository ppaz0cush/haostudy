import { useEffect, useMemo, useState } from 'react';
import { createDocument, retryDocument, saveDocument, useDocument, useHistoryEpoch } from '@/data';
import { isEmptyDocument, type DocBlock, type Id } from '@/domain';
import type { PassageTarget } from '@/navigation';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import type { BlockActions } from './BlockHandle';
import { DocumentOutline } from './DocumentOutline';
import type { WordsToConcept } from './editor-notes';
import { DocumentReader } from './DocumentReader';
import { MissingText } from './MissingText';
import { TextPlaceContext } from './open-diagram';
import type SafeEditor from './SafeEditor';
import { useShownPassage } from './show-passage';
import type { StartingText } from './starting-texts';
import { useEarlyTyping } from './use-early-typing';

let loadedEditor: typeof SafeEditor | null = null;

/** Also used to fetch the editor's code ahead of time, so opening the first document is fast. */
export async function loadEditor(): Promise<void> {
  loadedEditor = (await import('./SafeEditor')).default;
}

/** React's `lazy` would remember a download that failed until the page is loaded again. */
function useEditor() {
  const [{ Editor, hasFailed }, setState] = useState({ Editor: loadedEditor, hasFailed: false });
  const isLoading = !Editor && !hasFailed;
  useEffect(() => {
    if (!isLoading) return;
    loadEditor().then(
      () => setState({ Editor: loadedEditor, hasFailed: false }),
      (error: unknown) => {
        console.warn(error);
        setState({ Editor: null, hasFailed: true });
      },
    );
  }, [isLoading]);
  return { Editor, hasFailed, retry: () => setState({ Editor: null, hasFailed: false }) };
}

interface EditableDocumentProps {
  /** The concept, question or template that the document belongs to. */
  ownerId: Id;
  /** Null when nothing has been written yet. The document is created with the first edit. */
  documentId: Id | null;
  onCreate: (documentId: Id) => void;
  /** Called after each change, e.g. to update the owner's modification date. */
  onEdited?: () => void;
  /** Offered when the text is not stored any more. */
  onOpenHistory: () => void;
  placeholder?: string;
  /** Starts at the first letter, or behind the last one to go on with the text. */
  autoFocus?: boolean | 'end';
  /** Nothing comes below it on the page, so the empty space there belongs to the text. */
  isLast?: boolean;
  /** Whether an empty text says what it can start with. */
  offersTemplates?: boolean;
  /** After the text was started with a template. */
  onStart?: (template: StartingText) => void;
  /** The heading of the only section that is shown. Everything without it. */
  onlySection?: Id | null;
  /** Shows the text in the same way, but it cannot be changed. */
  isReadOnly?: boolean;
  /** More for the menu of a block. */
  blockActions?: BlockActions;
  /** Offers to make a concept of words with a note, in one step with what it changes itself. The words become a link to it. Null: nothing was made. */
  onMakeConcept?: WordsToConcept;
  /** Where to go in the text. */
  passage?: PassageTarget | null;
  /** Shows a diagram beside the text. Without it, it opens on top of the page. */
  onOpenDiagram?: (blockId: Id) => void;
}

/** Give it a `key` with the owner's id, because the editor keeps its own state. */
export function EditableDocument(props: EditableDocumentProps) {
  // After the data was replaced, e.g. by a backup, nothing of the old editor may be left.
  const epoch = useHistoryEpoch((state) => state.epoch);
  return <WithKeyboard key={epoch} {...props} />;
}

function WithKeyboard(props: EditableDocumentProps) {
  const { field, take } = useEarlyTyping(Boolean(props.autoFocus));
  return (
    <>
      {field}
      <OpenDocument {...props} takeTyped={take} />
    </>
  );
}

function OpenDocument({
  ownerId,
  documentId,
  onCreate,
  onEdited,
  onOpenHistory,
  placeholder = 'Write something, or press “/” for blocks',
  autoFocus,
  isLast,
  offersTemplates,
  onStart,
  onlySection,
  isReadOnly,
  blockActions,
  onMakeConcept,
  passage,
  onOpenDiagram,
  takeTyped,
}: EditableDocumentProps & { takeTyped: () => string }) {
  const entry = useDocument(documentId);
  const stored = entry.status === 'ready' ? entry.value.blocks : null;
  // Once there is something to write in, it stays whatever happens. When nothing was written yet, for example, the
  // first words may come from elsewhere while the user is writing. The document appears in the editor then.
  const [isOpen, setOpen] = useState(false);
  if (!isOpen && (!documentId || entry.status === 'ready')) setOpen(true);
  const [startsAgain, setStartsAgain] = useState(false);
  const { Editor, hasFailed, retry } = useEditor();
  const [text, setText] = useState<HTMLDivElement | null>(null);

  const place = useMemo(
    () => ({ ownerId, documentId, open: onOpenDiagram, onEdited }),
    [ownerId, documentId, onOpenDiagram, onEdited],
  );
  useShownPassage(text, passage, stored, place);

  if (entry.status === 'loading' && !isOpen) return <Loading label="Loading document…" />;
  if (entry.status === 'missing' && documentId && !isOpen && !startsAgain) {
    return (
      <MissingText
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={onOpenHistory}>Version history…</Button>
            <Button onClick={() => setStartsAgain(true)}>Write a new text</Button>
          </div>
        }
      />
    );
  }
  const failure = documentId && entry.status === 'error' && (
    <EmptyState
      title="The document could not be loaded"
      description={entry.message}
      action={<Button onClick={() => retryDocument(documentId)}>Try again</Button>}
    />
  );
  if (failure && !isOpen) return failure;

  return (
    <TextPlaceContext value={place}>
      <div key={Editor ? 'editor' : 'reader'} ref={setText} className="contents">
        {failure}
        {stored && <DocumentOutline text={text} blocks={stored} />}
        {hasFailed && (
          <EmptyState
            title="The editor could not be loaded"
            description="HaoStudy needs a connection for that. Your data is safe."
            action={<Button onClick={retry}>Try again</Button>}
          />
        )}
        {Editor ? (
          <Editor
            ownerId={ownerId}
            stored={stored}
            placeholder={placeholder}
            autoFocus={autoFocus || startsAgain}
            isLast={isLast}
            offersTemplates={offersTemplates}
            onStart={onStart}
            onlySection={onlySection}
            isReadOnly={isReadOnly}
            blockActions={blockActions}
            onMakeConcept={onMakeConcept}
            takeTyped={takeTyped}
            onChange={(blocks, basedOn) => {
              if (documentId) {
                saveDocument(documentId, blocks, basedOn);
                onEdited?.();
              } else if (!isEmptyDocument(blocks)) {
                onCreate(createDocument(ownerId, blocks, basedOn));
              }
            }}
          />
        ) : stored && (hasFailed || !onlySection) ? (
          <DocumentReader blocks={stored} className={hasFailed ? undefined : 'doc-pending'} />
        ) : (
          !hasFailed && <Loading />
        )}
      </div>
    </TextPlaceContext>
  );
}

interface EditablePartProps {
  /** The concept, question or template that the text belongs to. */
  ownerId: Id;
  blocks: readonly DocBlock[];
  /** `basedOn` is what the change was made to. Others may have written something since. */
  onChange: (blocks: DocBlock[], basedOn: readonly DocBlock[]) => void;
  isReadOnly: boolean;
  placeholder: string;
}

/** A part of a stored text with an editor of its own, such as a note in a diagram. */
export function EditablePart({ blocks, ...props }: EditablePartProps) {
  const { Editor, hasFailed, retry } = useEditor();
  if (Editor) return <Editor stored={blocks} takeTyped={() => ''} isLast {...props} />;
  return (
    <>
      {hasFailed && (
        <Button onClick={retry} className="mb-2">
          Load the editor again
        </Button>
      )}
      <DocumentReader blocks={blocks} className={hasFailed ? undefined : 'doc-pending'} />
    </>
  );
}
