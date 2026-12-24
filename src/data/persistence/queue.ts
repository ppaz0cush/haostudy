import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { UI } from '@/shared/config/ui-config';
import type { StorageChange } from '../gateway/types';
import type { UnsavedChange } from './journal';

export interface SaveStatus {
  phase: 'saved' | 'pending' | 'saving' | 'error';
  unsaved: number;
  error: string | null;
  lastSavedAt: number | null;
}

interface QueueOptions {
  save: (changes: readonly StorageChange[]) => Promise<void>;
  onSaved: (changes: readonly StorageChange[]) => void;
  journal: { write: (changes: readonly UnsavedChange[]) => boolean; clear: () => void };
}

export interface PersistenceQueue {
  useStatus: UseBoundStore<StoreApi<SaveStatus>>;
  enqueue: (changes: readonly QueuedChange[]) => void;
  /** Saves everything now. Resolves to false when saving failed; the changes stay queued. */
  flush: () => Promise<boolean>;
  get: (table: StorageChange['table'], id: string) => UnsavedChange | undefined;
  /** Replaces an unsaved change after it was merged with a newer stored version (`base`). */
  rebase: (change: UnsavedChange) => void;
  /** Forgets everything unsaved, after a running save has finished. For replacing all data. */
  discard: () => Promise<void>;
  /** Unsaved changes in the order they were made. */
  pending: () => UnsavedChange[];
  /** Secures unsaved changes synchronously because the page may be about to close. */
  secure: () => boolean;
}

export type QueuedChange = StorageChange & Partial<Pick<UnsavedChange, 'at' | 'base'>>;

const keyOf = ({ table, id }: { table: string; id: string }) => `${table}:${id}`;

/**
 * Write-behind queue. Only the newest version of each record is kept, so dragging or typing
 * results in few writes. Everything waiting is saved as one atomic batch; a failed batch stays
 * queued beneath newer changes and is retried with increasing delays.
 */
export function createPersistenceQueue({ save, onSaved, journal }: QueueOptions): PersistenceQueue {
  const { persistDelay, saveRetry } = UI;
  let waiting = new Map<string, UnsavedChange>();
  let inFlight = new Map<string, UnsavedChange>();
  let running: Promise<boolean> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstWaitingAt = 0;
  let failures = 0;

  const useStatus = create<SaveStatus>()(() => ({
    phase: 'saved',
    unsaved: 0,
    error: null,
    lastSavedAt: null,
  }));

  const all = () => new Map([...inFlight, ...waiting]);
  const publish = (patch: Partial<SaveStatus>) =>
    useStatus.setState({ ...patch, unsaved: all().size });

  const schedule = (delay: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delay);
  };

  const run = async (): Promise<boolean> => {
    inFlight = waiting;
    waiting = new Map();
    publish({ phase: 'saving' });
    const batch = [...inFlight.values()];
    try {
      await save(batch.map(({ table, id, value }) => ({ table, id, value }) as StorageChange));
    } catch (error) {
      // Newer versions win, but still count as changes to what was stored before this batch.
      for (const [key, newer] of waiting) {
        const older = inFlight.get(key);
        if (older) waiting.set(key, { ...newer, base: older.base });
      }
      waiting = all();
      inFlight = new Map();
      failures++;
      journal.write([...waiting.values()]);
      publish({ phase: 'error', error: error instanceof Error ? error.message : String(error) });
      schedule(Math.min(saveRetry.maxDelay, saveRetry.initialDelay * 2 ** (failures - 1)));
      return false;
    }
    inFlight = new Map();
    failures = 0;
    onSaved(batch);
    if (waiting.size === 0) {
      journal.clear();
      publish({ phase: 'saved', error: null, lastSavedAt: Date.now() });
    } else {
      journal.write([...waiting.values()]);
      publish({ phase: 'pending', error: null, lastSavedAt: Date.now() });
    }
    return true;
  };

  const flush = async (): Promise<boolean> => {
    clearTimeout(timer);
    if (running) {
      await running;
      return waiting.size > 0 && failures === 0 ? flush() : failures === 0;
    }
    if (waiting.size === 0) return true;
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
        waiting.delete(key);
        waiting.set(key, { at: now, ...change, base: earlier ? earlier.base : change.base });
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
    get: (table, id) => {
      const key = keyOf({ table, id });
      return waiting.get(key) ?? inFlight.get(key);
    },
    rebase(change) {
      waiting.set(keyOf(change), change);
      if (failures === 0) schedule(persistDelay);
      publish({});
    },
    async discard() {
      clearTimeout(timer);
      await running;
      clearTimeout(timer);
      waiting = new Map();
      failures = 0;
      journal.clear();
      publish({ phase: 'saved', error: null });
    },
    pending: () => [...all().values()],
    secure: () => all().size === 0 || journal.write([...all().values()]),
  };
}
