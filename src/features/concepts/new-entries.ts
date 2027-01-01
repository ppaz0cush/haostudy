import type { LucideIcon } from 'lucide-react';
import type { FieldValue, Id, Priority, Space, Status } from '@/domain';
import { createRegistry } from '@/shared/lib/registry';
import type { PopupAnchor } from '@/shared/ui/menu-types';

/** What a new concept has from the beginning, because the table view in which it is made asks every concept for it. Nothing of it is missing by mistake. */
export interface NewConceptGiven {
  typeId?: Id;
  topicIds?: readonly Id[];
  priority?: Priority;
  /** His own fields, by their id. */
  values?: Readonly<Record<Id, FieldValue>>;
  status?: Status;
}

/** Something that can be made with “+ New”: a concept, a question, a concept with an empty knowledge graph. */
export interface NewEntry {
  id: string;
  /** “Knowledge graph”. */
  label: string;
  icon: LucideIcon;
  /**
   * Asks for what it needs, usually only a name, in a popup at `anchor`, makes the concept in one step for undo, and opens it with `openConcept`. What `given` says wins over
   * what the entry would take itself, except that an entry for one type keeps its type.
   */
  start: (anchor: PopupAnchor, given: NewConceptGiven) => void;
  /** In Tech and Life, if nothing is said. */
  spaces?: readonly Space[];
}

/** For the button “+ New” (`features/tables/NewButton.tsx`). `src/app/plugged-in.ts` fills it. */
export const NEW_ENTRIES = createRegistry<NewEntry>();
