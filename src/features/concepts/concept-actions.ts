import { CalendarClock, Compass, CopyPlus, History, Maximize2, Shapes, Trash2 } from 'lucide-react';
import { copyText, transact, useEntities } from '@/data';
import {
  choicesOf,
  createConcept,
  documentIdFor,
  isEmptyDocument,
  onOneLine,
  TYPE_FIELD_ID,
  updateConcepts,
  type Concept,
  type ConceptPatch,
  type Id,
} from '@/domain';
import { openDatesEditor } from '@/features/fields';
import { openHistory } from '@/features/history';
import { copyLink, goTo, openConcept, openInNewTab, routes } from '@/navigation';
import { reasonOf } from '@/shared/lib/format';
import type { MenuEntry, MenuItem, PopupAnchor } from '@/shared/ui/menu-types';
import { toast } from '@/shared/ui/toast';
import { nameOf } from './concept-name';
import { removeConcepts } from './deleting/remove-concepts';

/** What is done with concepts from the interface, with its wording and undo. */
export const conceptActions = {
  update(ids: readonly Id[], patch: ConceptPatch, label: string): void {
    transact({ label }, (tx) => updateConcepts(tx, ids, patch));
  },

  /** With a page and drawings of its own. Lines and results belong to the one that it is a copy of. */
  async duplicate({ title, typeId, topicIds, status, priority, values, documentId }: Concept) {
    const blocks = documentId ? await copyText(documentId) : [];
    const hasText = !isEmptyDocument(blocks);
    const { id } = transact({ label: 'Duplicate concept' }, (tx, contents) => {
      const copy = createConcept(tx, {
        // Lists show the first line.
        title: title.replace(/^.*/, (line) => `${line} (copy)`),
        ...{ typeId, topicIds, status, priority, values },
      });
      if (hasText) {
        const copyOfText = documentIdFor(copy.id);
        updateConcepts(tx, [copy.id], { documentId: copyOfText });
        contents.addText({ id: copyOfText, blocks });
      }
      return copy;
    });
    return id;
  },
};

const typeEntries = ({ id, typeId }: Concept): MenuItem[] =>
  choicesOf(useEntities.getState().choices.values(), TYPE_FIELD_ID).map((type) => ({
    label: onOneLine(type.name),
    tone: type.color,
    checked: type.id === typeId,
    onSelect: () => conceptActions.update([id], { typeId: type.id }, 'Set type'),
  }));

export interface ConceptMenuOptions {
  /** Where a popup of an entry belongs. */
  anchor: PopupAnchor;
  /** Whether it fills the window already. */
  isPage?: boolean;
  /** Whether it is explored already, which has an entry of its own for going on from it. */
  isExplored?: boolean;
  /** Called after it has disappeared, where it is open. */
  onDeleted?: () => void;
}

/** What can be done with one concept, wherever it is shown. */
export const conceptMenu = (
  concept: Concept,
  { anchor, isPage, isExplored, onDeleted }: ConceptMenuOptions,
): MenuEntry[] => {
  const { id } = concept;
  const path = routes.concept(id);
  return [
    ...(isPage
      ? []
      : [
          {
            label: 'Open in the full window',
            icon: Maximize2,
            onSelect: () => openConcept(id, { show: 'full' }),
          },
        ]),
    openInNewTab(path),
    copyLink(path),
    { type: 'separator' },
    {
      type: 'submenu',
      label: 'Type',
      icon: Shapes,
      items: typeEntries(concept),
    },
    {
      label: 'Duplicate',
      icon: CopyPlus,
      onSelect: () =>
        void conceptActions.duplicate(concept).then(
          (copyId) => openConcept(copyId),
          (error: unknown) =>
            toast({
              title: `“${nameOf(concept)}” could not be copied`,
              description: reasonOf(error),
            }),
        ),
    },
    ...(isExplored
      ? []
      : [{ label: 'Explore', icon: Compass, onSelect: () => goTo(routes.explore(id)) }]),
    {
      label: 'Version history…',
      icon: History,
      onSelect: () => openHistory({ collection: 'concepts', id }),
    },
    {
      label: 'Created and modified…',
      icon: CalendarClock,
      onSelect: () => openDatesEditor(anchor, id),
    },
    { type: 'separator' },
    {
      label: 'Delete',
      icon: Trash2,
      danger: true,
      onSelect: () => removeConcepts([id], onDeleted),
    },
  ];
};
