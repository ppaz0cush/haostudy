import { createNewConcept, transact, undoHandle, useEntities } from '@/data';
import { onOneLine, type Id } from '@/domain';
import { subpageActions } from '@/features/subpages';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { showConceptTab } from './concept-tab';
import { ConceptQuickAdd } from './ConceptQuickAdd';

interface NewConceptOptions {
  topicIds?: readonly Id[];
  /** The page in Knowledge that it is put on, also when an existing one is chosen. */
  subpageId?: Id | undefined;
  /** Shows the created or chosen concept. */
  open: (id: Id) => void;
}

let justCreated: Id | null = null;

/** Whether the document that is shown now belongs to a concept that has just been named, so that typing goes on there. */
export const isJustCreated = (id: Id): boolean => id === justCreated;

/** For a concept that was created in another way, right before it is opened. */
export function noteJustCreated(id: Id): void {
  justCreated = id;
  showConceptTab('document');
}

/** Only once: who comes back later, for example with the arrow keys in the table, keeps the keyboard. */
export const forgetJustCreated = (): void => {
  justCreated = null;
};

/** Quick creation from anywhere: name, Enter, and write. Everything else is filled in later. */
export function openNewConcept({ topicIds = [], subpageId, open }: NewConceptOptions): void {
  const subpage = subpageId ? useEntities.getState().subpages.get(subpageId) : undefined;
  const position = { x: window.innerWidth / 2 - 180, y: window.innerHeight * 0.16 };
  openPopover(position, (close) => (
    <ConceptQuickAdd
      placeholder={
        subpage ? `New or existing concept for ${onOneLine(subpage.name)}` : 'New concept'
      }
      getHint={({ subpageIds }) =>
        subpage && subpageIds.includes(subpage.id) ? 'on this page' : undefined
      }
      className="w-90"
      onCancel={close}
      onPick={(concept) => {
        close();
        if (subpage && !concept.subpageIds.includes(subpage.id)) {
          subpageActions.putOn('concepts', [concept.id], subpage.id);
        }
        open(concept.id);
      }}
      onCreate={(title) => {
        const known = topicIds.filter((id) => useEntities.getState().topics.has(id));
        const concept = transact({ label: 'Create concept' }, (tx) =>
          createNewConcept(tx, {
            title,
            topicIds: known,
            subpageIds: subpage && tx.get('subpages', subpage.id) ? [subpage.id] : [],
          }),
        );
        toast({
          title: `Created “${concept.title}”`,
          action: { label: 'Undo', onClick: undoHandle() },
        });
        close();
        noteJustCreated(concept.id);
        open(concept.id);
      }}
    />
  ));
}
