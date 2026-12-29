import { create } from 'zustand';
import { readLinkedConcepts, transact, undoHandle, useEntities } from '@/data';
import {
  conceptsOnHighBoards,
  deleteBoard,
  deleteConcepts,
  updateConcepts,
  whatGoes,
  type Board,
  type Concept,
  type Id,
} from '@/domain';
import { plural, reasonOf } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';

/** What would go, in the dialog that shows it before anything happens. */
interface Plan {
  boards: readonly Board[];
  concepts: readonly Concept[];
  /** How much stays. */
  kept: { boards: number; concepts: number };
}
export const useCleanUp = create<{ plan: Plan | null }>()(() => ({ plan: null }));
export const closeCleanUp = (): void => useCleanUp.setState({ plan: null });

type Linked = Awaited<ReturnType<typeof readLinkedConcepts>>;

function contentsWith(linked: Linked) {
  const { boards, boardNodes, concepts } = useEntities.getState();
  return {
    boards: [...boards.values()],
    nodes: [...boardNodes.values()],
    concepts: [...concepts.values()],
    linked,
  };
}

/** One at a time, however often somebody clicks while drawings are being loaded. */
let isLooking = false;
async function look(failure: string, act: (linked: Linked) => void): Promise<void> {
  if (isLooking) return;
  isLooking = true;
  try {
    act(await readLinkedConcepts());
  } catch (error) {
    // Without everything new and all drawings, something that is needed could look as if it was not.
    toast({ title: failure, description: `${reasonOf(error)} Nothing was changed.` });
  } finally {
    isLooking = false;
  }
}

const hasHighBoard = () =>
  [...useEntities.getState().boards.values()].some(({ priority }) => priority === 'high');

/** Gives every concept on a High board the same priority, so that it stays whatever happens to the board. */
export const markAsHigh = (): Promise<void> =>
  look('The concepts could not be marked', (linked) => {
    const { concepts } = useEntities.getState();
    const ids = [...conceptsOnHighBoards(contentsWith(linked))].filter((id) => {
      const concept = concepts.get(id);
      return concept && concept.priority !== 'high';
    });
    if (ids.length === 0) {
      toast({
        title: 'Nothing to mark',
        description: hasHighBoard()
          ? 'Every concept on a board with the priority High has it already.'
          : 'No board has the priority High. Set it in the menu of a board, or in the list of boards.',
      });
      return;
    }
    transact({ label: 'Mark as High' }, (tx) => updateConcepts(tx, ids, { priority: 'high' }));
    toast({
      title: `Marked ${plural(ids.length, 'concept')} as High`,
      description: `${ids.length === 1 ? 'It is' : 'They are'} on a board with the priority High.`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
  });

/** Shows what would go. */
export const openCleanUp = (): Promise<void> =>
  look('Draft could not be cleaned up', (linked) => {
    const { boards, concepts } = useEntities.getState();
    const going = whatGoes(contentsWith(linked));
    if (going.boards.length + going.concepts.length === 0) {
      toast({
        title: 'Nothing to clean up',
        description:
          boards.size + concepts.size === 0
            ? 'Draft is empty.'
            : 'Every board here is High, and every concept is High or on such a board.',
      });
      return;
    }
    const kept = {
      boards: boards.size - going.boards.length,
      concepts: concepts.size - going.concepts.length,
    };
    useCleanUp.setState({ plan: { ...going, kept } });
  });

const only = (items: readonly { id: Id }[], listed: readonly { id: Id }[]): Id[] => {
  const ids = new Set(listed.map(({ id }) => id));
  return items.flatMap(({ id }) => (ids.has(id) ? [id] : []));
};

/** Looks once more, because something may have changed since the list was shown. Only what was on it goes, and only if it still would. */
export async function cleanUp(plan: Plan): Promise<void> {
  closeCleanUp();
  await look('Draft could not be cleaned up', (linked) => {
    const going = whatGoes(contentsWith(linked));
    const boardIds = only(going.boards, plan.boards);
    const conceptIds = only(going.concepts, plan.concepts);
    const gone = [
      ...(boardIds.length > 0 ? [plural(boardIds.length, 'board')] : []),
      ...(conceptIds.length > 0 ? [plural(conceptIds.length, 'concept')] : []),
    ];
    if (gone.length === 0) {
      toast({ title: 'Nothing to clean up', description: 'All of it was changed in between.' });
      return;
    }
    transact({ label: 'Clean up' }, (tx) => {
      for (const id of boardIds) deleteBoard(tx, id);
      deleteConcepts(tx, conceptIds);
    });
    toast({
      title: `Moved ${gone.join(' and ')} to the trash`,
      description: 'The space is free once you delete them there for good.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  });
}
