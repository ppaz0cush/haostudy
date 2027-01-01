/** One thing that was done with a drawing. */
interface Step<T> {
  /** The drawing on the other side of it. */
  state: T;
  /** Its place among the steps that change the knowledge. */
  turn: number;
  /** The turn of the change of the knowledge that belongs to it: both are taken back together. */
  along?: number | undefined;
}

export interface Steps<T> {
  past: readonly Step<T>[];
  future: readonly Step<T>[];
  /** The turn of what was changed here last. */
  changedAt: number;
}

/** The history of what is no part of the drawing, such as a line between two concepts. */
export interface GeneralHistory {
  takeTurn: () => number;
  turns: () => { undo: number; redo: number; changedAt: number };
  /** Whether something was taken back. What somebody has gone on with since is kept. */
  undo: () => boolean;
  redo: () => boolean;
}

const MOST_STEPS = 200;
export const NO_STEPS = { past: [], future: [], changedAt: 0 } as const;

/**
 * Undo for a drawing that is one with that of the knowledge: making a concept and moving a node are done one after the other on the same canvas. `presentTurn` is that of the
 * general history: older steps were done before the user came here, and he cannot see what they were.
 */
export function createUndo<T>(
  presentTurn: number,
  {
    history,
    get,
    put,
  }: {
    history: () => GeneralHistory;
    get: () => Steps<T> & { present: T };
    put: (present: T, steps: Steps<T>) => void;
  },
) {
  let openedAt = presentTurn;
  return {
    /** `along` is the turn of what was changed in the knowledge by the same action. */
    step(next: T, along?: number): void {
      const { present, past } = get();
      const turn = history().takeTurn();
      put(next, {
        past: [...past, { state: present, turn, along }].slice(-MOST_STEPS),
        future: [],
        changedAt: turn,
      });
    },
    /** The last step goes on, such as moving something with a key that is held down. */
    extend(next: T): void {
      const { past, changedAt } = get();
      put(next, { past, future: [], changedAt });
    },
    /** Returns what is there now, or null when nothing of the drawing has changed. */
    undo(): T | null {
      const { past, future, present, changedAt } = get();
      const own = past.at(-1);
      const general = history().turns().undo;
      if (general > Math.max(openedAt, own?.turn ?? 0)) {
        history().undo();
        return null;
      }
      if (!own) return null;
      const isTogether = own.along !== undefined && own.along === general;
      if (isTogether && !history().undo()) {
        // A concept whose page was written on since stays, and so does the node that points to it. The next time, it goes on with what was before.
        put(present, { past: past.slice(0, -1), future, changedAt });
        return null;
      }
      const along = isTogether ? history().turns().redo : undefined;
      const back = { state: present, turn: history().takeTurn(), along };
      put(own.state, { past: past.slice(0, -1), future: [...future, back], changedAt });
      return own.state;
    },
    redo(): T | null {
      const { past, future, present, changedAt } = get();
      const own = future.at(-1);
      const general = history().turns();
      if (!own || own.turn < Math.max(general.redo, general.changedAt)) {
        if (general.redo > Math.max(openedAt, changedAt)) history().redo();
        return null;
      }
      const isTogether = own.along !== undefined && own.along === general.redo;
      if (isTogether && !history().redo()) {
        put(present, { past, future: future.slice(0, -1), changedAt });
        return null;
      }
      const along = isTogether ? history().turns().undo : undefined;
      const back = { state: present, turn: history().takeTurn(), along };
      put(own.state, { past: [...past, back], future: future.slice(0, -1), changedAt });
      return own.state;
    },
    /** What is there now comes from elsewhere. Undo would bring back what was before, without a word. */
    forget(): void {
      openedAt = history().takeTurn();
    },
  };
}

/** Runs something that can change the knowledge, and says which turn it was, if it was one. */
export function turnOf(history: GeneralHistory, run: () => void): number | undefined {
  const before = history.turns().undo;
  run();
  const after = history.turns().undo;
  return after > before ? after : undefined;
}
