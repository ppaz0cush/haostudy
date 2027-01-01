import { historyTurns, undoHandle } from '@/data';
import { takeBackOnCanvas } from '../say-undo';

interface Made {
  /** The address of the concept that was made. */
  link: string;
  /** The note that was on the element before, and is on the page of the concept now. */
  note: string;
  /** The step of the general history that leads to where it is not now: back, or there again. */
  turn: number;
  takeBack: ReturnType<typeof undoHandle>;
  isThere: boolean;
  /** Its element leads elsewhere because of another computer, and not because of undo. */
  isTakenOff: boolean;
}

/** Where an element leads, and whether the user has chosen that himself (`isChosen` in `concept-links.ts`). */
interface Pointing {
  pointer: string | null;
  isChosen: boolean;
}

/** How an element has to be after all. Without a link, it is as it was before, with its note. */
export interface Restored {
  elementId: string;
  link: string | null;
  note: string;
}

const NEVER = -1;

/**
 * Excalidraw has a history of its own, which knows nothing of concepts. So whenever undo takes the pointer to a new concept off its element, its page goes as well, and redo
 * brings both back.
 */
export function createMadeConcepts() {
  const made = new Map<string, Made>();
  return {
    /** Right after the step that made it. */
    add: (elementId: string, link: string, note: string) =>
      void made.set(elementId, {
        link,
        note,
        turn: historyTurns().undo,
        takeBack: undoHandle(),
        isThere: true,
        isTakenOff: false,
      }),
    /** After each change, with whether it was made here and not received from another computer. */
    follow(at: (elementId: string) => Pointing | undefined, isOwn: boolean): Restored[] {
      const restored: Restored[] = [];
      for (const [elementId, one] of made) {
        const now = at(elementId);
        if (!now) continue;
        const { link, note } = one;
        const isPointing = now.pointer === link;
        if (isPointing) one.isTakenOff = false;
        else if (!isOwn) one.isTakenOff = true;
        if (isPointing === one.isThere || one.isTakenOff || now.isChosen) continue;
        const turns = historyTurns();
        if (isPointing) {
          if (turns.redo === one.turn && takeBackOnCanvas('redone')) {
            one.turn = historyTurns().undo;
            one.isThere = true;
          } else restored.push({ elementId, link: null, note });
        } else if (turns.undo === one.turn) {
          if (takeBackOnCanvas('undone')) {
            one.turn = historyTurns().redo;
            one.isThere = false;
            // Somebody has written on its page since.
          } else restored.push({ elementId, link, note });
        } else if (!one.takeBack.isPossible()) made.delete(elementId);
        // Something else was done since, which stays. So there is no way forward again.
        else if (takeBackOnCanvas('undone', one.takeBack)) {
          one.turn = NEVER;
          one.isThere = false;
        } else restored.push({ elementId, link, note });
      }
      return restored;
    },
  };
}
