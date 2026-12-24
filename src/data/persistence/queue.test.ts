import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceReplacedError, type StorageChange, type UnsavedChange } from '../gateway/types';
import { fingerprint } from '../merge';
import { createPersistenceQueue } from './queue';

const change = (id: string, title: string): StorageChange =>
  ({ table: 'concepts', id, value: { id, title } }) as unknown as StorageChange;
const titles = (changes: readonly StorageChange[]) =>
  changes.map(({ value }) => (value as unknown as { title: string } | null)?.title);

function setup() {
  const saved: (string | undefined)[][] = [];
  const control = { error: null as Error | null, gate: null as Promise<void> | null };
  const onWorkspaceReplaced = vi.fn();
  let journaled: readonly UnsavedChange[] = [];
  const queue = createPersistenceQueue({
    save: async (changes) => {
      await control.gate;
      if (control.error) throw control.error;
      saved.push(titles(changes));
      return { revision: saved.length, changes: [...changes] };
    },
    onSaved: () => {},
    onWorkspaceReplaced,
    journal: {
      write: (changes) => {
        journaled = changes;
        return true;
      },
      clear: () => {
        journaled = [];
      },
    },
  });
  return { queue, saved, control, onWorkspaceReplaced, journaled: () => titles(journaled) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('persistence queue', () => {
  it('waits for a pause and writes only the newest version of a record', async () => {
    const { queue, saved } = setup();
    for (const title of ['a', 'b', 'c']) {
      queue.enqueue([change('1', title)]);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(250);
    expect(saved).toEqual([['c']]);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
  });

  it('writes regularly while changes never pause', async () => {
    const { queue, saved } = setup();
    for (let index = 0; index < 60; index++) {
      queue.enqueue([change('1', String(index))]);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(saved.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps failed changes, retries them, and lets newer versions win', async () => {
    const { queue, saved, control, journaled } = setup();
    control.error = new Error('offline');
    queue.enqueue([change('1', 'old'), change('2', 'other')]);
    await vi.advanceTimersByTimeAsync(250);
    expect(queue.useStatus.getState()).toMatchObject({
      phase: 'error',
      unsaved: 2,
      error: 'offline',
    });
    expect(journaled()).toEqual(['old', 'other']);

    queue.enqueue([change('1', 'new')]);
    expect(journaled()).toEqual(['other', 'new']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved).toEqual([]);

    control.error = null;
    await vi.advanceTimersByTimeAsync(2000);
    expect(saved).toEqual([['other', 'new']]);
    expect(journaled()).toEqual([]);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0, error: null });
  });

  it('remembers what was stored before a failed batch', async () => {
    const { queue, control } = setup();
    control.error = new Error('offline');
    const base = { id: '1', title: 'stored' };
    queue.enqueue([{ ...change('1', 'first'), base }]);
    const saving = queue.flush();
    queue.enqueue([{ ...change('1', 'second'), base: { id: '1', title: 'first' } }]);
    await saving;
    expect(queue.get('concepts', '1')).toMatchObject({ value: { title: 'second' }, base });
  });

  it('saves changes made during a save afterwards', async () => {
    const { queue, saved, control } = setup();
    let open = () => {};
    control.gate = new Promise((resolve) => (open = resolve));
    queue.enqueue([change('1', 'first')]);
    const flushing = queue.flush();
    queue.enqueue([change('1', 'second')]);
    open();
    await flushing;
    expect(saved).toEqual([['first']]);
    expect(queue.useStatus.getState().unsaved).toBe(1);
    await vi.advanceTimersByTimeAsync(300);
    expect(saved).toEqual([['first'], ['second']]);
  });

  it('knows the stored version even while an older change is still being saved', async () => {
    const { queue, control } = setup();
    let open = () => {};
    control.gate = new Promise((resolve) => (open = resolve));
    const version = (title: string, updatedAt: string) => ({ id: '1', title, updatedAt });
    const enqueue = (value: object, base: object) =>
      queue.enqueue([{ table: 'concepts', id: '1', value, base } as never]);
    const first = version('first', '10:00');
    enqueue(first, version('stored', '09:00'));
    const flushing = queue.flush();
    enqueue(version('second', '10:01'), version('first', '10:00'));
    // If the page closes now, nobody can tell whether the first version was stored.
    expect(queue.pending()).toMatchObject([
      { value: { title: 'second' }, base: { title: 'stored' }, sent: [fingerprint(first)] },
    ]);
    open();
    await flushing;
    expect(queue.pending()).toMatchObject([{ base: { title: 'first' } }]);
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
    await vi.advanceTimersByTimeAsync(300);
    expect(saved).toEqual([['meanwhile']]);
  });

  it('forgets everything when it is told to', async () => {
    const { queue, saved, control, journaled } = setup();
    control.error = new Error('offline');
    queue.enqueue([change('1', 'obsolete')]);
    await queue.flush();
    control.error = null;
    await queue.pause();
    queue.discard();
    queue.resume();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(saved).toEqual([]);
    expect(journaled()).toEqual([]);
  });
});
