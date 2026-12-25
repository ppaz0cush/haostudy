import { transact, undoHandle, useEntities } from '@/data';
import { createConcept, type Id } from '@/domain';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { showConceptTab } from './concept-tab';
import { ConceptQuickAdd } from './ConceptQuickAdd';

interface NewConceptOptions {
  topicIds?: readonly Id[];
  /** Shows the created or chosen concept. */
  open: (id: Id) => void;
}

let justCreated: Id | null = null;

/** Whether the document that is shown now belongs to a concept that has just been named, so that typing goes on there. */
export const isJustCreated = (id: Id): boolean => id === justCreated;

/** Only once: who comes back later, for example with the arrow keys in the table, keeps the keyboard. */
export const forgetJustCreated = (): void => {
  justCreated = null;
};

/** Quick creation from anywhere: name, Enter, and write. Everything else is filled in later. */
export function openNewConcept({ topicIds = [], open }: NewConceptOptions): void {
  const position = { x: window.innerWidth / 2 - 180, y: window.innerHeight * 0.16 };
  openPopover(position, (close) => (
    <ConceptQuickAdd
      placeholder="New concept"
      className="w-90"
      onCancel={close}
      onPick={(concept) => {
        close();
        open(concept.id);
      }}
      onCreate={(title) => {
        const known = topicIds.filter((id) => useEntities.getState().topics.has(id));
        const concept = transact({ label: 'Create concept' }, (tx) =>
          createConcept(tx, { title, topicIds: known }),
        );
        toast({
          title: `Created “${concept.title}”`,
          action: { label: 'Undo', onClick: undoHandle() },
        });
        close();
        justCreated = concept.id;
        showConceptTab('document');
        open(concept.id);
      }}
    />
  ));
}
