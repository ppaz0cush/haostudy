import { historyTurns, redo, takeTurn, undo, type UndoResult } from '@/data';
import type { Id } from '@/domain';
import type { Placement } from './place-concepts';

/** What the user has made of an exploration. */
export interface Picture {
  /** Concepts whose connections were added, in this order. */
  expandedIds: readonly Id[];
  hiddenIds: readonly Id[];
  placement: Placement;
}

interface PictureStep {
  label: string;
  /** What this step gives back. */
  picture: Picture;
  turn: number;
}

export interface ExplorationState extends Picture {
  /** Newest last. */
  undo: readonly PictureStep[];
  redo: readonly PictureStep[];
  /** The turn of the latest new step. */
  changedAt: number;
}

export const EMPTY_PICTURE: Picture = { expandedIds: [], hiddenIds: [], placement: new Map() };
export const NEW_EXPLORATION: ExplorationState = {
  ...EMPTY_PICTURE,
  undo: [],
  redo: [],
  changedAt: 0,
};

const pictureOf = ({ expandedIds, hiddenIds, placement }: Picture): Picture => ({
  expandedIds,
  hiddenIds,
  placement,
});

export function withStep(
  state: ExplorationState,
  label: string,
  change: Partial<Picture>,
): ExplorationState {
  const turn = takeTurn();
  return {
    ...state,
    ...change,
    undo: [...state.undo, { label, picture: pictureOf(state), turn }],
    redo: [],
    changedAt: turn,
  };
}

interface Outcome {
  state: ExplorationState;
  result: UndoResult | null;
}

/**
 * Hiding a concept looks like any other step, but is not part of the general history. Without this,
 * Ctrl+Z would skip it and take back something older that is not even on the screen.
 */
export function undoIn(state: ExplorationState): Outcome {
  const step = state.undo.at(-1);
  if (!step || step.turn < historyTurns().undo) return { state, result: undo() };
  return {
    state: {
      ...state,
      ...step.picture,
      undo: state.undo.slice(0, -1),
      redo: [...state.redo, { ...step, picture: pictureOf(state), turn: takeTurn() }],
    },
    result: { label: step.label, done: true },
  };
}

/** The step that was undone last, unless something new was done since, here or to the knowledge. */
export function redoIn(state: ExplorationState): Outcome {
  const general = historyTurns();
  const step = state.redo.at(-1);
  if (!step || step.turn < Math.max(general.redo, general.changedAt)) {
    return { state, result: general.redo > state.changedAt ? redo() : null };
  }
  return {
    state: {
      ...state,
      ...step.picture,
      undo: [...state.undo, { ...step, picture: pictureOf(state), turn: takeTurn() }],
      redo: state.redo.slice(0, -1),
    },
    result: { label: step.label, done: true },
  };
}
