import { changeText, useDocument, useEntities } from '@/data';
import type { DocBlock, Id } from '@/domain';
import type { TextPlace } from '@/features/documents';
import { routes } from '@/navigation';

export type Edit = (blocks: readonly DocBlock[]) => readonly DocBlock[];

/** A text for those who show and change it outside of its editor, such as the outline. */
export interface TextAccess {
  blocks: readonly DocBlock[];
  /** Null where it can only be read. */
  change: ((label: string, edit: Edit) => void) | null;
  /** Where a place in it can be found, for links to it. */
  addressOf: (blockId: Id) => string;
}

/** What a text has until it is there. */
export const NOT_LOADED: readonly DocBlock[] = [];

export function useTextAccess({
  ownerId,
  documentId: known,
  onEdited,
}: TextPlace): TextAccess & { isLoaded: boolean } {
  // The first heading of a new text is written before anybody else knows where the text is stored.
  const documentId = useEntities(({ concepts }) => concepts.get(ownerId)?.documentId ?? known);
  const entry = useDocument(documentId);
  return {
    blocks: entry.status === 'ready' ? entry.value.blocks : NOT_LOADED,
    isLoaded: documentId === null || entry.status === 'ready',
    change: documentId
      ? (label, edit) => {
          if (changeText(label, documentId, edit)) onEdited?.();
        }
      : null,
    addressOf: (blockId) => routes.concept(ownerId, blockId),
  };
}
