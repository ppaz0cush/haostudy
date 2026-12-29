import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { PARENTS_FIRST, type TableName } from '@/contract';
import type { Subpage } from '@/domain';
import { UI } from '@/shared/config/ui-config';
import { handOverInput, hasWaitingInput } from '@/shared/lib/waiting-input';
import { letBrowserDraw } from '@/shared/lib/when-idle';
import {
  ServerFailureError,
  UnsuitableBatchError,
  WorkspaceReplacedError,
  type SaveResult,
  type StorageChange,
  type UnsavedChange,
} from '../gateway/types';
import { firstOfEach, keyOf } from '../record-key';

export interface SaveStatus {
  phase: 'saved' | 'pending' | 'saving' | 'error';
  unsaved: number;
  /** Why saving failed last. */
  error: string | null;
  /** How many changes the server does not accept. They stay here, and do not keep the others from being saved. */
  refused: number;
  /** Whether everything that is not saved yet would survive a crash or a restart. Not when this browser has no space left for it. */
  isSecured: boolean;
  lastSavedAt: number | null;
}

interface QueueOptions {
  /** Stores a batch, and notes the edits that were `lost`. Every change in it names the batch already. */
  save: (
    batchId: string,
    changes: readonly UnsavedChange[],
    lost: readonly UnsavedChange[],
  ) => Promise<SaveResult>;
  /**
   * Shows what others have saved, and merges it with the unsaved changes (`rebase`, `drop`). Fails when that is
   * not possible at the moment.
   */
  catchUp: (delta: Extract<SaveResult, { type: 'behind' }>['delta']) => Promise<void>;
  /** Tries to make a record acceptable that refers to something that is gone. Returns null if it cannot. */
  repair?: (change: UnsavedChange) => Promise<StorageChange['value'] | null>;
  /** The changes belong to data that was replaced. The queue keeps them until it is told otherwise. */
  onWorkspaceReplaced: () => void;
  journal: {
    /** Returns whether everything would survive if the page was closed now. */
    write: (changes: readonly UnsavedChange[], lost: readonly UnsavedChange[]) => boolean;
  };
}

export interface PersistenceQueue {
  useStatus: UseBoundStore<StoreApi<SaveStatus>>;
  enqueue: (changes: readonly QueuedChange[]) => void;
  /** Saves everything now, also what was typed a moment ago. Resolves to false when something could not be saved; it stays queued. */
  flush: () => Promise<boolean>;
  get: (table: TableName, id: string) => UnsavedChange | undefined;
  /** Whether the server does not accept this change as it is. */
  isRefused: (table: TableName, id: string) => boolean;
  /** Replaces an unsaved change after it was merged with a newer stored version (`base`). */
  rebase: (change: UnsavedChange) => void;
  /** Forgets one change because it turned out to be stored or obsolete. */
  drop: (table: TableName, id: string) => void;
  /** Keeps an edit in the history that a later one from elsewhere has overruled. */
  noteLost: (change: UnsavedChange) => void;
  /**
   * Runs something while nothing is being saved. Whatever changes what this tab knows about the server has to run
   * in here: a batch says "I know everything up to there", and that must be true for each of its changes.
   */
  exclusive: <T>(task: () => Promise<T>) => Promise<T>;
  /** Stops saving, after a running save has finished. Changes are still collected. */
  pause: () => Promise<void>;
  resume: () => void;
  /** Unsaved changes in the order they were made. */
  pending: () => UnsavedChange[];
  /** Secures unsaved changes synchronously because the page may be about to close. */
  secure: () => boolean;
}

export type QueuedChange = StorageChange & Partial<Omit<UnsavedChange, keyof StorageChange>>;

/** Only batches that were answered with "behind" or refused get another name, so this is more than enough. */
const MAX_SENT = 50;
/** More would take the server too long. Such an operation is saved in several steps. */
const MAX_BATCH = 400;
/** Others cannot save this often within one attempt. Something is wrong then, and waiting is better. */
const MAX_CONFLICTS = 8;
/** After so many failures, one of the changes may be the reason. */
const FAILURES_BEFORE_SPLITTING = 3;
/** If the server cannot store so many single changes one after the other, they are not the reason. */
const FAILURES_IN_A_ROW = 3;

/** A newer version of an unsaved change is still based on what was stored before the older one. */
const supersede = (older: UnsavedChange, newer: UnsavedChange): UnsavedChange => ({
  ...newer,
  base: older.base,
  sent: older.sent,
  // The record goes with what was deleted, and the version is worth keeping, whatever happens afterwards.
  step: newer.step ?? older.step,
  keepsVersion: newer.keepsVersion ?? older.keepsVersion,
  last: lastOf(older, newer),
});

function lastOf(older: UnsavedChange, newer: UnsavedChange): object | undefined {
  if (!newer.step) return older.last;
  const before = older.value ?? undefined;
  // Several deletions can take links from a record, one after the other. It had all of them before the first one.
  return newer.value ? (older.last ?? before) : (newer.last ?? before ?? older.last);
}

const sentIn = (change: UnsavedChange, batchId: string): UnsavedChange =>
  change.sent?.includes(batchId)
    ? change
    : { ...change, sent: [...(change.sent ?? []), batchId].slice(-MAX_SENT) };

/** A record can only be stored after what it refers to, and deleted before that. */
const placeOf = ({ table, value, base }: UnsavedChange) => {
  const record: Partial<Subpage> = value ?? base ?? {};
  // A subpage can be in another one.
  const place = PARENTS_FIRST.indexOf(table) + (table === 'subpages' && record.parentId ? 0.5 : 0);
  return value ? place : 2 * PARENTS_FIRST.length - place;
};

/**
 * Write-behind queue. Only the newest version of each record is kept, so dragging or typing results in few
 * writes. Everything waiting is saved as one atomic batch; a failed batch stays queued beneath newer changes and is
 * retried with increasing delays.
 */
export function createPersistenceQueue({
  save,
  catchUp,
  repair = async () => null,
  onWorkspaceReplaced,
  journal,
}: QueueOptions): PersistenceQueue {
  const { persistDelay, longestPersistDelay, journalDelay, saveRetry } = UI;
  let waiting = new Map<string, UnsavedChange>();
  let inFlight = new Map<string, UnsavedChange>();
  let refused = new Map<string, { change: UnsavedChange; reason: string }>();
  let running: Promise<boolean> | null = null;
  let lock: Promise<unknown> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let journalTimer: ReturnType<typeof setTimeout> | undefined;
  let firstWaitingAt = 0;
  let failures = 0;
  let paused = false;
  let lost: UnsavedChange[] = [];
  /** Of the batch that is sent now, or was sent last and got no answer. */
  let batchId: string | null = null;
  /** Gets smaller to find out which change the server does not accept. */
  let limit = MAX_BATCH;

  const useStatus = create<SaveStatus>()(() => ({
    phase: 'saved',
    unsaved: 0,
    error: null,
    refused: 0,
    isSecured: true,
    lastSavedAt: null,
  }));

  const get = (key: string) => {
    const newer = waiting.get(key);
    const older = inFlight.get(key) ?? refused.get(key)?.change;
    return newer && older ? supersede(older, newer) : (newer ?? older);
  };
  const all = () => {
    const changes = new Map([
      ...[...refused].map(([key, { change }]) => [key, change] as const),
      ...inFlight,
    ]);
    for (const key of waiting.keys()) {
      changes.delete(key);
      changes.set(key, get(key)!);
    }
    return changes;
  };
  const isIdle = () => waiting.size === 0 && lost.length === 0;
  const publish = (patch: Partial<SaveStatus>) =>
    useStatus.setState({ ...patch, unsaved: all().size + lost.length, refused: refused.size });
  /** What to show when nothing is going on. */
  const settle = (patch: Partial<SaveStatus> = {}) => {
    const [first] = refused.values();
    if (first) publish({ ...patch, phase: 'error', error: first.reason });
    else publish({ ...patch, phase: isIdle() ? 'saved' : 'pending', error: null });
  };

  /** Something waits from now on, whoever has brought it. A save that is running or has failed is shown already. */
  const publishWaiting = () => {
    if (failures > 0 || running) publish({});
    else publish({ phase: refused.size > 0 ? 'error' : 'pending' });
  };

  const secure = (): boolean => {
    clearTimeout(journalTimer);
    journalTimer = undefined;
    const isSecured = journal.write([...all().values()], lost);
    if (isSecured !== useStatus.getState().isSecured) useStatus.setState({ isSecured });
    return isSecured;
  };
  /** A moment later, because writing takes time and the user may be typing. */
  const secureSoon = () => {
    journalTimer ??= setTimeout(secure, journalDelay);
  };

  const exclusive = <T>(task: () => Promise<T>): Promise<T> => {
    const result = lock.then(task, task);
    lock = result.catch(() => {});
    return result;
  };

  const hasWaitedLong = () => performance.now() - firstWaitingAt >= longestPersistDelay;
  const schedule = (delay: number) => {
    clearTimeout(timer);
    if (paused) return;
    timer = setTimeout(() => {
      // Somebody is still typing, and the next part follows in a moment. The first one is in the journal.
      const isMoreToCome = waiting.size > 0 && failures === 0 && hasWaitingInput();
      if (isMoreToCome && !hasWaitedLong()) return schedule(persistDelay);
      if (waiting.size === 0) retryRefused();
      void saveNow(true);
    }, delay);
  };
  const retryRefused = () => {
    for (const [key, { change }] of refused) if (!waiting.has(key)) waiting.set(key, change);
  };

  /** Moves changes to the next batch, and notes in each of them that it may be stored without us knowing. */
  const takeBatch = (id: string): UnsavedChange[] => {
    let next = [...waiting];
    if (next.length > limit) {
      next = next.toSorted(([, one], [, other]) => placeOf(one) - placeOf(other)).slice(0, limit);
    }
    for (const [key] of next) {
      const change = get(key)!;
      refused.delete(key);
      waiting.delete(key);
      inFlight.set(key, sentIn(change, id));
    }
    return [...inFlight.values()];
  };
  const putBack = () => {
    waiting = new Map([...all()].filter(([key]) => waiting.has(key) || inFlight.has(key)));
    inFlight = new Map();
  };
  const refuse = (key: string, reason: string) => {
    const change = waiting.get(key);
    if (!change) return;
    waiting.delete(key);
    refused.set(key, { change, reason });
  };

  /**
   * Saves everything that waits. When the server cannot store a batch, smaller ones are tried until the change is
   * found that is the reason. It is put aside, and the others are saved.
   */
  const attempt = async (isInBackground: boolean): Promise<void> => {
    const repaired = new Set<string>();
    let conflicts = 0;
    let failuresInARow = 0;

    /** What to do about a batch that cannot be stored as it is. */
    const examine = async (batch: readonly UnsavedChange[], noted: typeof lost, error: Error) => {
      const [change, ...others] = batch;
      if (others.length > 0) {
        limit = Math.ceil((others.length + 1) / 2);
        return;
      }
      if (!change) {
        // It was only about edits that were overruled. They can wait, but not for something that never works.
        if (!(error instanceof UnsuitableBatchError)) throw error;
        lost = lost.filter((edit) => !noted.includes(edit));
        return;
      }
      const reason = error.message;
      const key = keyOf(change);
      const value = repaired.has(key) ? null : await repair(change);
      const current = waiting.get(key);
      // The user may have changed it again while it was looked at. Then it gets another chance.
      if (current?.value !== change.value) return;
      if (!value) return refuse(key, reason);
      repaired.add(key);
      waiting.set(key, { ...current, value } as UnsavedChange);
    };

    while (!isIdle()) {
      const id = (batchId ??= crypto.randomUUID());
      const known = new Set(refused.keys());
      const batch = takeBatch(id);
      const noted = firstOfEach(lost);
      const isComplete = waiting.size === 0 && noted.length === lost.length;
      // Before it is sent: if the page closes now, the next start must recognize what was stored.
      secure();
      // Writing down and sending a large drawing takes several frames each. Whoever leaves the page has no time for that.
      if (isInBackground) await letBrowserDraw();
      let result: SaveResult;
      try {
        result = await save(id, batch, noted);
      } catch (error) {
        putBack();
        const isFailure = error instanceof ServerFailureError;
        const isSearching = limit < MAX_BATCH || failures + 1 >= FAILURES_BEFORE_SPLITTING;
        const isToBlame =
          error instanceof UnsuitableBatchError ||
          (isFailure && isSearching && ++failuresInARow <= FAILURES_IN_A_ROW);
        if (!isToBlame) throw error;
        await examine(batch, noted, error);
        continue;
      }
      batchId = null;
      failuresInARow = 0;
      if (result.type === 'saved') {
        inFlight = new Map();
        failures = 0;
        lost = lost.filter((change) => !noted.includes(change));
        secure();
        limit = isComplete ? MAX_BATCH : Math.min(MAX_BATCH, limit * 2);
        // Others may have been refused only because this one was missing.
        const wasHeldUp = (key: string) => known.has(key) || repaired.has(key);
        if (batch.some((change) => wasHeldUp(keyOf(change)))) retryRefused();
        // What was changed in the meantime waits for the next pause again.
        else if (isComplete) return;
        continue;
      }
      putBack();
      if (result.type === 'refused') {
        for (const { reason, ...record } of result.refused) refuse(keyOf(record), reason);
        continue;
      }
      if (++conflicts > MAX_CONFLICTS) throw new Error('Others are saving all the time');
      await catchUp(result.delta);
    }
    limit = MAX_BATCH;
  };

  const run = async (isInBackground: boolean): Promise<boolean> => {
    // While this waited for its turn, everything may have been replaced.
    if (paused) return false;
    publish({ phase: 'saving' });
    try {
      await attempt(isInBackground);
      failures = 0;
      secure();
      settle({ lastSavedAt: Date.now() });
      // The reason may have been the server after all.
      if (refused.size > 0) schedule(saveRetry.refusedDelay);
      return refused.size === 0;
    } catch (error) {
      failures++;
      secure();
      publish({ phase: 'error', error: error instanceof Error ? error.message : String(error) });
      if (error instanceof WorkspaceReplacedError) onWorkspaceReplaced();
      else schedule(Math.min(saveRetry.maxDelay, saveRetry.initialDelay * 2 ** (failures - 1)));
      return false;
    }
  };

  const saveNow = async (isInBackground = false): Promise<boolean> => {
    clearTimeout(timer);
    if (running) {
      await running;
      return waiting.size > 0 && failures === 0 ? saveNow() : failures === 0 && refused.size === 0;
    }
    if (isIdle()) return refused.size === 0;
    if (paused) return false;
    running = exclusive(() => run(isInBackground));
    try {
      return await running;
    } finally {
      running = null;
      if (waiting.size > 0 && failures === 0) schedule(persistDelay);
    }
  };

  return {
    useStatus,
    enqueue(changes) {
      if (changes.length === 0) return;
      if (waiting.size === 0) firstWaitingAt = performance.now();
      const now = new Date().toISOString();
      for (const change of changes) {
        const key = keyOf(change);
        const earlier = waiting.get(key);
        const latest: UnsavedChange = { at: now, ...change };
        waiting.delete(key);
        waiting.set(key, earlier ? supersede(earlier, latest) : latest);
      }
      secureSoon();
      publishWaiting();
      // The timer for the next attempt keeps running.
      if (failures > 0) return;
      // Continuous changes are still written every now and then.
      schedule(hasWaitedLong() ? 0 : persistDelay);
    },
    async flush() {
      handOverInput();
      // Whoever asks for it wants everything to be tried again.
      retryRefused();
      return saveNow();
    },
    get: (table, id) => get(keyOf({ table, id })),
    isRefused: (table, id) => {
      const key = keyOf({ table, id });
      return refused.has(key) && !waiting.has(key);
    },
    rebase(change) {
      const key = keyOf(change);
      refused.delete(key);
      waiting.set(key, change);
      if (failures === 0 && !running) schedule(persistDelay);
      publishWaiting();
    },
    drop(table, id) {
      const key = keyOf({ table, id });
      waiting.delete(key);
      refused.delete(key);
      secureSoon();
      if (all().size > 0) publish({});
      else if (!running) {
        failures = 0;
        settle();
      }
    },
    noteLost(change) {
      lost = [...lost, change];
      secureSoon();
      if (failures === 0 && !running) schedule(persistDelay);
      publishWaiting();
    },
    exclusive,
    async pause() {
      paused = true;
      clearTimeout(timer);
      await exclusive(async () => {});
      clearTimeout(timer);
    },
    resume() {
      paused = false;
      if (!isIdle()) schedule(persistDelay);
    },
    pending: () => [...all().values()],
    secure,
  };
}
