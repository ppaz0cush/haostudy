import { useNavigate } from 'react-router';
import { changeWiki, useDocument, useWiki } from '@/data';
import { isEmptyDocument, patch, type DocBlock, type Id } from '@/domain';
import { EditableDocument } from '@/features/documents';
import { saveAsTemplate } from '@/features/templates';
import { copyLink, routes, type PassageTarget } from '@/navigation';
import { toast } from '@/shared/ui/toast';
import { setEditing, useIsEditing } from './wiki-view';

/** What `useBlocks` returns until the text is there. */
export const NOT_LOADED: readonly DocBlock[] = [];

export function useBlocks(documentId: Id | null): readonly DocBlock[] {
  const entry = useDocument(documentId);
  return entry.status === 'ready' ? entry.value.blocks : NOT_LOADED;
}

interface WikiTextProps {
  table: 'articles' | 'boxNotes';
  id: Id;
  passage?: PassageTarget | null;
  /** The heading of the only section that is shown. */
  onlySection?: Id | null;
  placeholder?: string;
  autoFocus?: boolean;
}

/** The text of an article, or of a note. */
export function WikiText({
  table,
  id,
  passage,
  onlySection = null,
  placeholder,
  autoFocus,
}: WikiTextProps) {
  const navigate = useNavigate();
  const isEditing = useIsEditing();
  const documentId = useWiki((state) => state[table].get(id)?.documentId ?? null);
  const entry = useDocument(documentId);
  const isEmpty = !documentId || (entry.status === 'ready' && isEmptyDocument(entry.value.blocks));
  if (isEmpty && !isEditing) {
    return (
      <p className="py-1 text-fg-faint">
        Nothing is written here yet.{' '}
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-accent hover:underline"
        >
          Write something
        </button>
      </p>
    );
  }
  return (
    <EditableDocument
      key={id}
      ownerId={id}
      documentId={documentId}
      onCreate={(created) =>
        changeWiki(null, (tx) => patch(tx, table, id, { documentId: created }))
      }
      onOpenHistory={() => toast({ title: 'The trial of the Wiki keeps no earlier versions' })}
      offersTemplates={table === 'articles'}
      isLast
      onlySection={onlySection}
      isReadOnly={!isEditing}
      blockActions={(blocks, anchor) => [
        ...(table === 'articles' && blocks[0]
          ? [copyLink(routes.article(id, { blockId: blocks[0].id }))]
          : []),
        saveAsTemplate(blocks, anchor, (path) => void navigate(path)),
      ]}
      {...(passage !== undefined && { passage })}
      {...(placeholder && { placeholder })}
      {...(autoFocus && { autoFocus })}
    />
  );
}
