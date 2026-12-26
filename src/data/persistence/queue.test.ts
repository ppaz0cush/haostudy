import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UI } from '@/shared/config/ui-config';
import { addWaitingInput, removeWaitingInput } from '@/shared/lib/waiting-input';
import {
  ServerFailureError,
  UnsuitableBatchError,
  WorkspaceReplacedError,
  type SaveResult,
  type StorageChange,
  type UnsavedChange,
} from '../gateway/types';
import { createPersistenceQueue } from './queue';

const change = (id: string, title: string, table = 'concepts'): StorageChange =>
  ({ table, id, value: { id, title } }) as unknown as StorageChange;
const titleOf = ({ value }: StorageChange) => (value as unknown as { title: string } | null)?.title;
const titles = (changes: readonly StorageChange[]) => changes.map(titleOf);
const SAVED: SaveResult = { type: 'saved', position: { revision: 1, head: 'b' } };

function setup() {
  const saved: (string | undefined)[][] = [];
  const control = {
    error: null as Error | null,
    gate: null as Promise<void> | null,
    /** Titles that the server cannot store, and how it reacts to a batch with one of them. */
    poison: new Set<string>(),
    reaction: (): Error => new UnsuitableBatchError('It refers to something that does not exist'),
    results: [] as SaveResult[],
  };
  const onWorkspaceReplaced = vi.fn();
  let journaled: readonly UnsavedChange[] = [];
  let attempts = 0;
  const queue = createPersistenceQueue({
    save: async (_id, changes) => {
      attempts++;
      await control.gate;
      if (control.error) throw control.error;
      if (changes.some((one) => control.poison.has(titleOf(one) ?? ''))) throw control.reaction();
      const result = control.results.shift() ?? SAVED;
      if (result.type === 'saved') saved.push(titles(changes));
      return result;
    },
    catchUp: async () => {},
    onWorkspaceReplaced,
    journal: {
      write: (changes) => {
        journaled = changes;
        return true;
      },
    },
  });
  return {
    queue,
    saved,
    control,
    onWorkspaceReplaced,
    journaled: () => titles(journaled),
    attempts: () => attempts,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('persistence queue', () => {
  it('saves what somebody is typing at this moment, too, when everything is to be saved', async () => {
    const { queue, saved } = setup();
    const field = {};
    addWaitingInput(field, () => {
      removeWaitingInput(field);
      queue.enqueue([change('1', 'typed a moment ago')]);
    });
    expect(await queue.flush()).toBe(true);
    expect(saved).toEqual([['typed a moment ago']]);
  });

  it('waits for a pause and writes only the newest version of a record', async () => {
    const { queue, saved } = setup();
    for (const title of ['a', 'b', 'c']) {
      queue.enqueue([change('1', title)]);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(saved).toEqual([['c']]);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
  });

  it('writes regularly while changes never pause', async () => {
    const { queue, saved } = setup();
    for (let index = 0; index < 60; index++) {
      queue.enqueue([change('1', String(index))]);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(saved.length).toBeGreaterThanOrEqual(3);
    // Every request counts on the free plan.
    expect(saved.length).toBeLessThanOrEqual(5);
  });

  it('waits a little while somebody is still typing, because the next part follows in a moment', async () => {
    const { queue, saved, journaled } = setup();
    const field = {};
    addWaitingInput(field, () => {});
    queue.enqueue([change('1', 'first part')]);
    await vi.advanceTimersByTimeAsync(UI.longestPersistDelay - UI.persistDelay);
    expect(saved).toEqual([]);
    expect(journaled()).toEqual(['first part']);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(saved).toEqual([['first part']]);

    queue.enqueue([change('1', 'second part')]);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(saved).toHaveLength(1);
    removeWaitingInput(field);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(saved).toHaveLength(2);
  });

  it('writes a change down a moment after it was made, long before it is saved', async () => {
    const { queue, journaled } = setup();
    queue.enqueue([change('1', 'typed')]);
    await vi.advanceTimersByTimeAsync(250);
    expect(journaled()).toEqual(['typed']);
  });

  it('keeps failed changes, retries them, and lets newer versions win', async () => {
    const { queue, saved, control, journaled } = setup();
    control.error = new Error('offline');
    queue.enqueue([change('1', 'old'), change('2', 'other')]);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(queue.useStatus.getState()).toMatchObject({
      phase: 'error',
      unsaved: 2,
      error: 'offline',
    });
    expect(journaled()).toEqual(['old', 'other']);

    queue.enqueue([change('1', 'new')]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(journaled()).toEqual(['other', 'new']);
    expect(saved).toEqual([]);

    control.error = null;
    await vi.advanceTimersByTimeAsync(2000);
    expect(saved).toEqual([['other', 'new']]);
    expect(journaled()).toEqual([]);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0, error: null });
  });

  it('saves by itself again after the only change that had failed is gone', async () => {
    const { queue, saved, control } = setup();
    control.error = new Error('offline');
    queue.enqueue([change('1', 'taken back')]);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    queue.drop('concepts', '1');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'saved', error: null });
    control.error = null;
    queue.enqueue([change('2', 'typed later')]);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(saved).toEqual([['typed later']]);
  });

  it('remembers what was stored before a failed batch, and in which batches it was sent', async () => {
    const { queue, control } = setup();
    control.error = new Error('offline');
    const base = { id: '1', title: 'stored' };
    queue.enqueue([{ ...change('1', 'first'), base }]);
    const saving = queue.flush();
    queue.enqueue([{ ...change('1', 'second'), base: { id: '1', title: 'first' } }]);
    await saving;
    expect(queue.get('concepts', '1')).toMatchObject({ value: { title: 'second' }, base });
    expect(queue.get('concepts', '1')?.sent).toHaveLength(1);
    // However long there is no answer, the batch keeps its name. Hundreds of them would not fit.
    await queue.flush();
    expect(queue.get('concepts', '1')?.sent).toHaveLength(1);
    control.error = null;
    await queue.flush();
    queue.enqueue([change('1', 'third')]);
    control.error = new Error('offline');
    await queue.flush();
    expect(queue.get('concepts', '1')?.sent).toHaveLength(1);
  });

  it('saves changes made during a save afterwards', async () => {
    const { queue, saved, control } = setup();
    let open = () => {};
    control.gate = new Promise((resolve) => (open = resolve));
    queue.enqueue([change('1', 'first')]);
    const flushing = queue.flush();
    await vi.advanceTimersByTimeAsync(0);
    queue.enqueue([change('1', 'second')]);
    // If the page closes now, nobody can tell whether the first version was stored.
    expect(queue.pending()).toMatchObject([
      { value: { title: 'second' }, sent: [expect.any(String) as string] },
    ]);
    open();
    await flushing;
    expect(saved).toEqual([['first']]);
    expect(queue.useStatus.getState().unsaved).toBe(1);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(saved).toEqual([['first'], ['second']]);
  });

  it('repeats a batch at once when others have saved something in between', async () => {
    const { queue, saved, control } = setup();
    const behind: SaveResult = {
      type: 'behind',
      delta: { position: { revision: 2, head: 'c' }, changes: [] },
    };
    control.results = [behind, behind];
    queue.enqueue([change('1', 'mine')]);
    expect(await queue.flush()).toBe(true);
    expect(saved).toEqual([['mine']]);
  });

  it('never lets a check of the server run at the same time as a save', async () => {
    const { queue, saved, control } = setup();
    let open = () => {};
    control.gate = new Promise((resolve) => (open = resolve));
    queue.enqueue([change('1', 'mine')]);
    const saving = queue.flush();
    const savedBefore: number[] = [];
    const checking = queue.exclusive(async () => void savedBefore.push(saved.length));
    await vi.advanceTimersByTimeAsync(100);
    expect(savedBefore).toEqual([]);
    open();
    await Promise.all([saving, checking]);
    expect(savedBefore).toEqual([1]);
  });

  it('stops saving into a workspace that was replaced, and keeps the changes', async () => {
    const { queue, control, onWorkspaceReplaced, journaled } = setup();
    control.error = new WorkspaceReplacedError();
    queue.enqueue([change('1', 'late')]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onWorkspaceReplaced).toHaveBeenCalledTimes(1);
    expect(titles(queue.pending())).toEqual(['late']);
    expect(journaled()).toEqual(['late']);
  });

  it('collects changes while it is paused', async () => {
    const { queue, saved } = setup();
    await queue.pause();
    queue.enqueue([change('1', 'meanwhile')]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await queue.flush()).toBe(false);
    expect(saved).toEqual([]);
    queue.resume();
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(saved).toEqual([['meanwhile']]);
  });
});

describe('a change that the server cannot store', () => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) => change(String(index), `title ${index}`));

  it('is found without asking for each change on its own', async () => {
    const { queue, saved, control, attempts } = setup();
    control.poison.add('title 321');
    queue.enqueue(many(500));
    expect(await queue.flush()).toBe(false);
    expect(saved.flat()).toHaveLength(499);
    expect(titles(queue.pending())).toEqual(['title 321']);
    expect(attempts()).toBeLessThan(40);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'error', refused: 1, unsaved: 1 });
  });

  it('does not keep later changes from being saved, and is repeated when it is asked for', async () => {
    const { queue, saved, control } = setup();
    control.poison.add('bad');
    queue.enqueue([change('1', 'bad')]);
    await queue.flush();
    queue.enqueue([change('2', 'good')]);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(saved).toEqual([['good']]);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'error', refused: 1 });
    control.poison.clear();
    expect(await queue.flush()).toBe(true);
    expect(saved).toEqual([['good'], ['bad']]);
  });

  it('is tried again on its own after a while', async () => {
    const { queue, saved, control } = setup();
    control.poison.add('bad');
    queue.enqueue([change('1', 'bad')]);
    await queue.flush();
    control.poison.clear();
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    expect(saved).toEqual([['bad']]);
  });

  it('takes along what was only refused because of it, once it is repaired', async () => {
    const { queue, saved, control } = setup();
    control.poison = new Set(['too long', 'needs the document']);
    queue.enqueue([
      change('doc', 'too long', 'documents'),
      change('1', 'needs the document'),
      change('2', 'good'),
    ]);
    await queue.flush();
    expect(saved).toEqual([['good']]);
    control.poison.clear();
    queue.enqueue([change('doc', 'shorter', 'documents')]);
    await vi.advanceTimersByTimeAsync(UI.persistDelay);
    expect(saved).toEqual([['good'], ['shorter'], ['needs the document']]);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'saved', refused: 0 });
  });

  it('is found even if the server only crashes over it', async () => {
    const { queue, saved, control } = setup();
    control.poison.add('title 3');
    control.reaction = () => new ServerFailureError('The server could not finish this');
    queue.enqueue(many(6));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(saved.flat()).toHaveLength(5);
    expect(titles(queue.pending())).toEqual(['title 3']);
  });

  it('is not blamed for a server that does not work at all', async () => {
    const { queue, saved, control, attempts } = setup();
    control.error = new ServerFailureError('Something unexpected happened on the server');
    queue.enqueue(many(200));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    // Not one request for each change.
    expect(attempts()).toBeLessThan(120);
    control.error = null;
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    expect(saved.flat()).toHaveLength(200);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
  });

  it('sends a very large operation in several steps, with what is referred to first', async () => {
    const { queue, saved } = setup();
    queue.enqueue([...many(700), change('top', 'topic', 'topics')]);
    expect(await queue.flush()).toBe(true);
    expect(saved.map((batch) => batch.length)).toEqual([400, 301]);
    expect(saved[0]?.[0]).toBe('topic');
  });
});
