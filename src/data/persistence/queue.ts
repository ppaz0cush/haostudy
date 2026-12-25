import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { UI } from '@/shared/config/ui-config';
import {
  WorkspaceReplacedError,
  type SavedBatch,
  type StorageChange,
  type UnsavedChange,
} from '../gateway/types';
import { fingerprint } from '../merge';

export interface SaveStatus {
  phase: 'saved' | 'pending' | 'saving' | 'error';
  unsaved: number;
  error: string | null;
  lastSavedAt: number | null;
}

interface QueueOptions {
  save: (changes: readonly UnsavedChange[]) => Promise<SavedBatch>;
  onSaved: (saved: SavedBatch, sent: readonly UnsavedChange[]) => void;
  /** Called after every attempt, whether it was successful or not. `isSaving` is false again then. */
  onSettled?: () => void;
  /** The changes belong to data that is gone. The queue keeps them until it is told otherwise. */
  onWorkspaceReplaced: () => void;
  journal: { write: (changes: readonly UnsavedChange[]) => boolean; clear: () => void };
}

export interface PersistenceQueue {
  useStatus: UseBoundStore<StoreApi<SaveStatus>>;
  enqueue: (changes: readonly QueuedChange[]) => void;
  /** Saves everything now. Resolves to false when saving failed; the changes stay queued. */
  flush: () => Promise<boolean>;
  get: (table: StorageChange['table'], id: string) => UnsavedChange | undefined;
  /** Whether a change of this record is on its way to the storage. */
  isSaving: (table: StorageChange['table'], id: string) => boolean;
  /** Replaces an unsaved change after it was merged with a newer stored version (`base`). */
  rebase: (change: UnsavedChange) => void;
  /** Forgets one change because it turned out to be stored or obsolete. */
  drop: (table: StorageChange['table'], id: string) => void;
  /** Stops saving, after a running save has finished. Changes are still collected. */
  pause: () => Promise<void>;
  resume: () => void;
  /** Forgets everything unsaved. Call `pause` first. */
  discard: () => void;
  /** Unsaved changes in the order they were made. */
  pending: () => UnsavedChange[];
  /** Secures unsaved changes synchronously because the page may be about to close. */
  secure: () => boolean;
}

export type QueuedChange = StorageChange & Partial<Omit<UnsavedChange, keyof StorageChange>>;

const keyOf = ({ table, id }: { table: string; id: string }) => `${table}:${id}`;
const MAX_SENT = 50;

/** A newer version of an unsaved change is still based on what was stored before the older one. */
const supersede = (older: UnsavedChange, newer: UnsavedChange): UnsavedChange => ({
  ...newer,
  base: older.base,
  sent: older.sent,
});

/** Notes that this version may reach the storage without this tab learning about it. */
const markSent = (change: UnsavedChange): UnsavedChange =>
  change.value
    ? { ...change, sent: [...(change.sent ?? []), fingerprint(change.value)].slice(-MAX_SENT) }
    : change;

/**
 * Write-behind queue. Only the newest version of each record is kept, so dragging or typing
 * results in few writes. Everything waiting is saved as one atomic batch; a failed batch stays
 * queued beneath newer changes and is retried with increasing delays.
 */
export function createPersistenceQueue({
  save,
  onSaved,
  onSettled = () => {},
  onWorkspaceReplaced,
  journal,
}: QueueOptions): PersistenceQueue {
  const { persistDelay, saveRetry } = UI;
  let waiting = new Map<string, UnsavedChange>();
  let inFlight = new Map<string, UnsavedChange>();
  let running: Promise<boolean> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstWaitingAt = 0;
  let failures = 0;
  let paused = false;

  const useStatus = create<SaveStatus>()(() => ({
    phase: 'saved',
    unsaved: 0,
    error: null,
    lastSavedAt: null,
  }));

  const get = (key: string) => {
    const newer = waiting.get(key);
    const older = inFlight.get(key);
    return newer && older ? supersede(older, newer) : (newer ?? older);
  };
  const all = () => {
    const changes = new Map(inFlight);
    for (const key of waiting.keys()) {
      changes.delete(key);
      changes.set(key, get(key)!);
    }
    return changes;
  };
  const publish = (patch: Partial<SaveStatus>) =>
    useStatus.setState({ ...patch, unsaved: all().size });

  const schedule = (delay: number) => {
    clearTimeout(timer);
    if (!paused) timer = setTimeout(() => void flush(), delay);
  };

  const run = async (): Promise<boolean> => {
    const batch = [...waiting.values()];
    inFlight = new Map([...waiting].map(([key, change]) => [key, markSent(change)]));
    waiting = new Map();
    publish({ phase: 'saving' });
    let saved: SavedBatch;
    try {
      saved = await save(batch);
    } catch (error) {
      waiting = all();
      inFlight = new Map();
      failures++;
      journal.write([...waiting.values()]);
      publish({ phase: 'error', error: error instanceof Error ? error.message : String(error) });
      if (error instanceof WorkspaceReplacedError) onWorkspaceReplaced();
      else schedule(Math.min(saveRetry.maxDelay, saveRetry.initialDelay * 2 ** (failures - 1)));
      // Last, because it may find that nothing is left to save.
      onSettled();
      return failures === 0;
    }
    inFlight = new Map();
    failures = 0;
    onSaved(saved, batch);
    if (waiting.size === 0) {
      journal.clear();
      publish({ phase: 'saved', error: null, lastSavedAt: Date.now() });
    } else {
      journal.write([...waiting.values()]);
      publish({ phase: 'pending', error: null, lastSavedAt: Date.now() });
    }
    onSettled();
    return true;
  };

  const flush = async (): Promise<boolean> => {
    clearTimeout(timer);
    if (running) {
      await running;
      return waiting.size > 0 && failures === 0 ? flush() : failures === 0;
    }
    if (waiting.size === 0) return true;
    if (paused) return false;
    running = run();
    try {
      return await running;
    } finally {
      running = null;
      // Changes made while saving wait for the usual pause again.
      if (waiting.size > 0 && failures === 0) schedule(persistDelay);
    }
  };

  return {
    useStatus,
    enqueue(changes) {
      if (changes.length === 0) return;
      if (waiting.size === 0) firstWaitingAt = Date.now();
      const now = new Date().toISOString();
      for (const change of changes) {
        const key = keyOf(change);
        const earlier = waiting.get(key);
        const latest: UnsavedChange = { at: now, ...change };
        waiting.delete(key);
        waiting.set(key, earlier ? supersede(earlier, latest) : latest);
      }
      if (failures > 0) {
        // The retry timer keeps running; extend the safety copy with the new changes.
        journal.write([...all().values()]);
        publish({});
        return;
      }
      if (!running) publish({ phase: 'pending' });
      else publish({});
      // Continuous changes are still written every couple of seconds.
      const waited = Date.now() - firstWaitingAt;
      schedule(waited > persistDelay * 8 ? 0 : persistDelay);
    },
    flush,
    get: (table, id) => get(keyOf({ table, id })),
    isSaving: (table, id) => inFlight.has(keyOf({ table, id })),
    rebase(change) {
      waiting.set(keyOf(change), change);
      if (failures === 0) schedule(persistDelay);
      publish({});
    },
    drop(table, id) {
      waiting.delete(keyOf({ table, id }));
      if (all().size > 0) publish({});
      else {
        clearTimeout(timer);
        failures = 0;
        journal.clear();
        publish({ phase: 'saved', error: null });
      }
    },
    async pause() {
      paused = true;
      clearTimeout(timer);
      await running;
      clearTimeout(timer);
    },
    resume() {
      paused = false;
      if (waiting.size > 0) schedule(persistDelay);
    },
    discard() {
      waiting = new Map();
      failures = 0;
      journal.clear();
      publish({ phase: 'saved', error: null });
    },
    pending: () => [...all().values()],
    secure: () => all().size === 0 || journal.write([...all().values()]),
  };
}
