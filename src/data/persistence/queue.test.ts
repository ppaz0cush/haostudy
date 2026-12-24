import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StorageChange } from '../gateway/types';
import type { UnsavedChange } from './journal';
import { createPersistenceQueue } from './queue';

const change = (id: string, title: string): StorageChange =>
  ({ table: 'concepts', id, value: { id, title } }) as unknown as StorageChange;
const titles = (changes: readonly StorageChange[]) =>
  changes.map(({ value }) => (value as unknown as { title: string } | null)?.title);

function setup() {
  const saved: (string | undefined)[][] = [];
  const control = { fail: false, gate: null as Promise<void> | null };
  let journaled: readonly UnsavedChange[] = [];
  const queue = createPersistenceQueue({
    save: async (changes) => {
      await control.gate;
      if (control.fail) throw new Error('offline');
      saved.push(titles(changes));
    },
    onSaved: () => {},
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
  return { queue, saved, control, journaled: () => titles(journaled) };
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
    control.fail = true;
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

    control.fail = false;
    await vi.advanceTimersByTimeAsync(2000);
    expect(saved).toEqual([['other', 'new']]);
    expect(journaled()).toEqual([]);
    expect(queue.useStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0, error: null });
  });

  it('remembers what was stored before a failed batch', async () => {
    const { queue, control } = setup();
    control.fail = true;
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

  it('forgets everything when all data is replaced', async () => {
    const { queue, saved, control, journaled } = setup();
    control.fail = true;
    queue.enqueue([change('1', 'obsolete')]);
    await queue.flush();
    control.fail = false;
    await queue.discard();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(saved).toEqual([]);
    expect(journaled()).toEqual([]);
  });
});
