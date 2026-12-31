import { changeText, useDocument, useEntities } from '@/data';
import type { Diagram, DocBlock, Id } from '@/domain';
import type { TextPlace } from '@/features/documents';
import { routes, type PassageView } from '@/navigation';

export type Edit = (blocks: readonly DocBlock[]) => readonly DocBlock[];

/** A text for those who show and change it outside of its editor: the outline, and everything about diagrams. */
export interface TextAccess {
  ownerId: Id;
  blocks: readonly DocBlock[];
  /** Null where it can only be read. Without a label, the change is no step for undo. */
  change: ((label: string | null, edit: Edit) => void) | null;
  /** Where a place in it can be found, for links to it. */
  addressOf: ((blockId?: Id, view?: PassageView) => string) | null;
}

/** What a text has until it is there. */
export const NOT_LOADED: readonly DocBlock[] = [];

export function useTextAccess(place: TextPlace | null): TextAccess & { isLoaded: boolean } {
  const ownerId = place?.ownerId ?? '';
  // The first diagram of a new text is opened before anybody else knows where the text is stored.
  const documentId = useEntities(
    ({ concepts, questions, templates }) =>
      concepts.get(ownerId)?.documentId ??
      questions.get(ownerId)?.answerDocumentId ??
      templates.get(ownerId)?.documentId ??
      place?.documentId ??
      null,
  );
  const addressOf = useAddress(ownerId);
  const entry = useDocument(documentId);
  return {
    ownerId,
    blocks: entry.status === 'ready' ? entry.value.blocks : NOT_LOADED,
    isLoaded: documentId === null || entry.status === 'ready',
    change: documentId
      ? (label, edit) => {
          if (changeText(label, documentId, edit)) place?.onEdited?.();
        }
      : null,
    addressOf,
  };
}

function useAddress(ownerId: Id): TextAccess['addressOf'] {
  const type = useEntities(({ concepts, questions, templates }) =>
    concepts.has(ownerId)
      ? 'concept'
      : questions.has(ownerId)
        ? 'question'
        : templates.has(ownerId)
          ? 'template'
          : null,
  );
  return type && ((blockId, view) => routes[type](ownerId, blockId, view));
}

/** Goes to a place in the text: a block, or a part of a diagram. */
export type Go = (blockId?: Id, view?: PassageView) => void;

export const layerAt = (diagram: Diagram, blockId: Id | null | undefined) =>
  diagram.layers.find((layer) => layer.blockId === blockId);
