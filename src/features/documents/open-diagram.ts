import { createContext } from 'react';
import { create } from 'zustand';
import type { Diagram, Id } from '@/domain';

/** What the diagrams of a text need to know about where they are. */
export interface TextPlace {
  /** The concept, question or template whose text it is. */
  ownerId: Id;
  /** Null as long as nothing is stored, and where the text can only be read. */
  documentId: Id | null;
  /** Shows a diagram beside the text. Without it, it opens on top of the page. */
  open?: ((blockId: Id) => void) | undefined;
  /** Counts as a change of whose text it is. */
  onEdited?: (() => void) | undefined;
}

/** Null where a text is only looked at, such as an earlier version of one. */
export const TextPlaceContext = createContext<TextPlace | null>(null);

/** What the editor stores of a diagram. */
export interface PackedProps {
  name: string;
  inside: string;
}

/**
 * Changes a diagram in the text around it, and saves that at once: a name can still be committed when its page has just disappeared. Null where the text can only
 * be read.
 */
export type ChangeDiagram = (id: Id, change: (now: PackedProps) => Partial<PackedProps>) => void;
export const ChangeDiagramContext = createContext<ChangeDiagram | null>(null);

interface OpenDiagram {
  /** As it was in the text when it was opened, for a text that can only be read. */
  diagram: Diagram;
  /** The diagram itself, or one of its layers or notes. */
  blockId: Id;
  place: TextPlace | null;
}

/** The diagram that covers the app at the moment. */
export const useOpenDiagram = create<{ open: OpenDiagram | null }>()(() => ({ open: null }));

export const closeDiagram = (): void => useOpenDiagram.setState({ open: null });

export function openDiagram(
  place: TextPlace | null,
  diagram: Diagram,
  blockId: Id = diagram.id,
): void {
  if (place?.open) place.open(blockId);
  else useOpenDiagram.setState({ open: { diagram, blockId, place } });
}
