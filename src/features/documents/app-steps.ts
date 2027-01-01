import { redoDepth, undoDepth } from '@tiptap/pm/history';
import { historyTurns, redo, undo, undoHandle } from '@/data';
import { toastUndo } from '@/shared/ui/toast';
import type { DocumentEditor } from './editor-schema';

/** A step of the general history that was made in this text, such as a concept made of some words. */
interface AppStep {
  /** How many steps of the editor came before it. */
  depth: number;
  /** Its place in the general history. */
  turn: number;
  takeBack: ReturnType<typeof undoHandle>;
}

/**
 * The editor has a history of its own, and what also changes records is a step of the general one. For the user, there is only one Ctrl+Z: it takes back what he did last in
 * this text, whichever it is. So these steps have their place between those of the editor.
 */
export function createAppSteps(
  editor: DocumentEditor,
  /** Stores what was written since. Otherwise it would look as if somebody else had changed the text in between. */
  flush: () => void,
) {
  let done: AppStep[] = [];
  let undone: AppStep[] = [];
  /** How many steps of the editor could be brought back when the last of these was taken back. More, or none: something was written since. */
  let redoable = 0;

  return {
    /** Right after the step was made. */
    add: () => {
      const depth = undoDepth(editor.prosemirrorState);
      done = [
        ...done.filter((one) => one.depth <= depth),
        { depth, turn: historyTurns().undo, takeBack: undoHandle() },
      ];
      undone = [];
    },
    /** True when it was the turn of one of these. */
    undo: (): boolean => {
      // Those that were taken back in another way, as with the button of their message.
      done = done.filter(({ takeBack }) => takeBack.isPossible());
      const state = editor.prosemirrorState;
      const last = done.at(-1);
      if (!last || undoDepth(state) > last.depth) return false;
      done = done.slice(0, -1);
      flush();
      // If something else was changed elsewhere since, only this one goes, and there is no way forward again.
      const isNext = historyTurns().undo === last.turn;
      const outcome = isNext ? undo() : last.takeBack();
      toastUndo('undone', outcome);
      if (isNext && outcome?.done) {
        undone = [...undone, { ...last, turn: historyTurns().redo }];
        redoable = redoDepth(state);
      }
      return true;
    },
    redo: (): boolean => {
      const state = editor.prosemirrorState;
      const last = undone.at(-1);
      if (!last || undoDepth(state) !== last.depth) return false;
      const isNext = historyTurns().redo === last.turn && redoDepth(state) === redoable;
      undone = isNext ? undone.slice(0, -1) : [];
      if (!isNext) return false;
      flush();
      toastUndo('redone', redo());
      done = [...done, { ...last, turn: historyTurns().undo, takeBack: undoHandle() }];
      return true;
    },
  };
}
