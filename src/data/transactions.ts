import { create } from 'zustand';
import {
  canExist,
  isConceptInUse,
  nowIso,
  type CollectionName,
  type Collections,
  type Id,
  type Tx,
} from '@/domain';
import { applyEntityChanges, createRecordingTx, type EntityChange } from './entity-store';
import { persistence, type QueuedChange } from './persistence';

const HISTORY_LIMIT = 200;
const MERGE_WINDOW = 1500;
let nextEntryId = 1;

interface HistoryEntry {
  id: number;
  label: string;
  changes: readonly EntityChange[];
  mergeKey?: string;
  restoresDates?: boolean;
  at: number;
}

interface HistoryState {
  /** Undo and redo stacks by scope, newest last. */
  scopes: ReadonlyMap<string, { undo: readonly HistoryEntry[]; redo: readonly HistoryEntry[] }>;
}

const EMPTY = { undo: [], redo: [] } as const;
const useHistoryStore = create<HistoryState>()(() => ({ scopes: new Map() }));

const stacksOf = (scope: string) => useHistoryStore.getState().scopes.get(scope) ?? EMPTY;

function setStacks(scope: string, undo: readonly HistoryEntry[], redo: readonly HistoryEntry[]) {
  const scopes = new Map(useHistoryStore.getState().scopes);
  scopes.set(scope, { undo: undo.slice(-HISTORY_LIMIT), redo });
  useHistoryStore.setState({ scopes });
}

export interface TransactOptions {
  /** Names the action in undo messages, for example "Delete concept". */
  label: string;
  /** Undo stack to use. A board passes its own so Ctrl+Z there only affects that board. */
  scope?: string;
  /** Consecutive transactions with the same key within a moment become one undo step. */
  mergeKey?: string;
  /** Set to false for bookkeeping that is not an action of its own. */
  undoable?: boolean;
  /** The dates are what the user changed. Undoing anything else is a modification of its own. */
  restoresDates?: boolean;
}

/** The scope for actions that are undone from their toast instead of by keyboard. */
export const APP_SCOPE = 'app';
export const boardScope = (boardId: Id): string => `board:${boardId}`;

/**
 * The way to change metadata. Runs a domain operation atomically, updates the screen at once,
 * makes it undoable and queues it for saving. When the operation throws, nothing happens.
 */
export function transact<T>(options: TransactOptions, operation: (tx: Tx) => T): T {
  const tx = createRecordingTx();
  const result = operation(tx);
  const changes = tx.changes();
  if (changes.length === 0) return result;
  publish(changes);
  if (options.undoable === false) return result;

  const { label, scope = APP_SCOPE, mergeKey, restoresDates } = options;
  const { undo } = stacksOf(scope);
  const last = undo.at(-1);
  const now = Date.now();
  if (last && mergeKey && last.mergeKey === mergeKey && now - last.at < MERGE_WINDOW) {
    const merged = { ...last, changes: mergeChanges(last.changes, changes), at: now };
    setStacks(scope, [...undo.slice(0, -1), merged], []);
  } else {
    setStacks(
      scope,
      [...undo, { id: nextEntryId++, label, changes, mergeKey, restoresDates, at: now }],
      [],
    );
  }
  return result;
}

function publish(changes: readonly EntityChange[]): void {
  applyEntityChanges(changes);
  persistence.enqueue(
    changes.map(
      ({ collection, id, before, after }) =>
        ({ table: collection, id, value: after ?? null, base: before }) as QueuedChange,
    ),
  );
}

function mergeChanges(
  earlier: readonly EntityChange[],
  later: readonly EntityChange[],
): EntityChange[] {
  const merged = new Map(earlier.map((change) => [`${change.collection}:${change.id}`, change]));
  for (const change of later) {
    const key = `${change.collection}:${change.id}`;
    const first = merged.get(key);
    merged.set(key, first ? ({ ...change, before: first.before } as EntityChange) : change);
  }
  return [...merged.values()];
}

/**
 * Reverses an entry on top of the current state instead of restoring old snapshots:
 * - edits: only fields that still hold the value from this entry go back, so later edits survive;
 * - deletions: the record returns, unless something it points to is gone by now;
 * - creations: the record is removed, except a concept that has been edited or used since,
 *   because that would destroy work that is not part of this step.
 */
function revert(entry: HistoryEntry): EntityChange[] {
  const tx = createRecordingTx();
  const ownIds = new Set(entry.changes.map((change) => change.id));
  // Restore concepts and boards first, because other records refer to them.
  const parentsFirst = entry.changes.toSorted((a, b) => rank(a.collection) - rank(b.collection));
  for (const { collection, id, before, after } of parentsFirst) {
    const current = tx.get(collection, id);
    if (!before) {
      const keep =
        collection === 'concepts' && (current !== after || isConceptInUse(tx, id, ownIds));
      if (!keep) tx.remove(collection, id);
    } else if (!after) {
      if (!current && canExist(tx, collection, before)) tx.put(collection, before);
    } else if (current) {
      tx.update(collection, id, revertedFields(before, after, current, entry.restoresDates));
    }
  }
  return tx.changes();
}

const rank = (collection: CollectionName): number =>
  ['topics', 'concepts', 'boards', 'questions'].includes(collection) ? 0 : 1;

function revertedFields<T extends Collections[CollectionName]>(
  before: T,
  after: T,
  current: T,
  restoresDates = false,
): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof T>) {
    if (before[key] === after[key]) continue;
    if (key === 'datesSetAt') Object.assign(patch, { datesSetAt: nowIso() });
    else if (key === 'updatedAt' && !restoresDates) Object.assign(patch, { updatedAt: nowIso() });
    else if (current[key] === after[key]) patch[key] = before[key];
    else if (isIdList(before[key]) && isIdList(after[key]) && isIdList(current[key])) {
      patch[key] = revertedIds(before[key], after[key], current[key]) as T[keyof T];
    }
  }
  return patch;
}

const isIdList = (value: unknown): value is readonly Id[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Takes back what was added and returns what was removed, keeping additions made since. */
const revertedIds = (before: readonly Id[], after: readonly Id[], current: readonly Id[]): Id[] => [
  ...current.filter((id) => before.includes(id) || !after.includes(id)),
  ...before.filter((id) => !after.includes(id) && !current.includes(id)),
];

/** Moves the newest entry from one stack to the other; the reversal itself is the opposite step. */
function step(scope: string, direction: 'undo' | 'redo'): string | null {
  const stacks = stacksOf(scope);
  const entry = stacks[direction].at(-1);
  if (!entry) return null;
  const changes = revert(entry);
  if (changes.length > 0) publish(changes);
  const rest = stacks[direction].slice(0, -1);
  const opposite = { ...entry, changes, mergeKey: undefined };
  if (direction === 'undo') {
    setStacks(scope, rest, changes.length > 0 ? [...stacks.redo, opposite] : stacks.redo);
  } else {
    setStacks(scope, changes.length > 0 ? [...stacks.undo, opposite] : stacks.undo, rest);
  }
  return entry.label;
}

/** Returns the label of the undone action, or null when there was nothing to undo. */
export const undo = (scope: string = APP_SCOPE): string | null => step(scope, 'undo');
export const redo = (scope: string = APP_SCOPE): string | null => step(scope, 'redo');

/** For "Undo" in a toast: reverses the latest action of the scope, even if others followed. */
export function undoHandle(scope: string = APP_SCOPE): () => void {
  const id = stacksOf(scope).undo.at(-1)?.id;
  return () => {
    const { undo: entries, redo: undone } = stacksOf(scope);
    const entry = entries.find((candidate) => candidate.id === id);
    if (!entry) return;
    const changes = revert(entry);
    if (changes.length > 0) publish(changes);
    setStacks(
      scope,
      entries.filter((candidate) => candidate !== entry),
      undone,
    );
  };
}

export function useHistory(scope: string): { undoLabel: string | null; redoLabel: string | null } {
  const stacks = useHistoryStore((state) => state.scopes.get(scope)) ?? EMPTY;
  return {
    undoLabel: stacks.undo.at(-1)?.label ?? null,
    redoLabel: stacks.redo.at(-1)?.label ?? null,
  };
}

/** Text editors have an undo history of their own. They start anew when this changes. */
export const useHistoryEpoch = create<{ epoch: number }>()(() => ({ epoch: 0 }));

export function clearHistory(): void {
  useHistoryStore.setState({ scopes: new Map() });
  useHistoryEpoch.setState(({ epoch }) => ({ epoch: epoch + 1 }));
}
