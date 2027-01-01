import { historyTurns, redo, undo, undoHandle } from '@/data';
import { sayUndo } from '../say-undo';

interface Made {
  /** The address of the concept that was made. */
  link: string;
  /** The step of the general history that leads to where it is not now: back, or there again. */
  turn: number;
  takeBack: ReturnType<typeof undoHandle>;
  isThere: boolean;
  /** Its element leads elsewhere because the user wanted that, and not because of undo. */
  isTakenOff: boolean;
}

/**
 * Excalidraw has a history of its own, which knows nothing of concepts. So whenever undo takes the pointer to a new concept off its element, its page goes as well, and redo
 * brings both back.
 */
export function createMadeConcepts() {
  const made = new Map<string, Made>();
  return {
    /** Right after the step that made it. */
    add: (elementId: string, link: string) =>
      void made.set(elementId, {
        link,
        ...{ turn: historyTurns().undo, takeBack: undoHandle() },
        ...{ isThere: true, isTakenOff: false },
      }),
    /** Before something else than undo changes where the element leads. */
    takeOff(elementId: string): void {
      const one = made.get(elementId);
      if (one) one.isTakenOff = true;
    },
    /** After each change, with whether it was made here and not received from another computer. Returns the elements that have to lead to their concept again, because somebody has written on its page since. */
    follow(
      pointerAt: (elementId: string) => string | null | undefined,
      isOwn: boolean,
    ): [string, string][] {
      const kept: [string, string][] = [];
      for (const [elementId, one] of made) {
        const pointer = pointerAt(elementId);
        if (pointer === undefined) continue;
        const isPointing = pointer === one.link;
        if (isPointing) one.isTakenOff = false;
        else if (!isOwn) one.isTakenOff = true;
        if (isPointing === one.isThere || one.isTakenOff) continue;
        const turns = historyTurns();
        if (isPointing) {
          if (turns.redo !== one.turn || !sayUndo('redone', redo())) continue;
          one.turn = historyTurns().undo;
          one.isThere = true;
        } else if (turns.undo === one.turn) {
          if (sayUndo('undone', undo())) {
            one.turn = historyTurns().redo;
            one.isThere = false;
          } else kept.push([elementId, one.link]);
        } else {
          // Something else was done since, which stays. And it can be undone already, from elsewhere.
          made.delete(elementId);
          if (!one.takeBack.isPossible()) continue;
          if (!sayUndo('undone', one.takeBack())) kept.push([elementId, one.link]);
        }
      }
      return kept;
    },
  };
}
