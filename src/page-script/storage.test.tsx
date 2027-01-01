import { expect, it, vi } from 'vitest';
import { createMemory, type Texts } from './memory';
import { createLocalStorage, createSessionStorage } from './storage';

function start(texts: Texts = {}) {
  const onChange = vi.fn<(name: string) => void>();
  const onWrite = vi.fn<(name: string, text: string | undefined) => void>();
  const memory = createMemory(texts, onChange);
  return { memory, onChange, onWrite, ...createLocalStorage(memory, onWrite) };
}

it('behaves like the one of the browser, in every way in which pages use it', () => {
  const ways = (storage: Storage): unknown[] => {
    storage.setItem('a', 1 as unknown as string);
    storage.b = { toString: () => 'two' };
    storage['đã học'] = '🎯';
    const seen: unknown[] = [
      storage.getItem('a'),
      storage.b,
      storage['đã học'],
      storage.getItem('none'),
      storage.none,
      storage.length,
      'a' in storage,
      'none' in storage,
      Object.keys(storage).toSorted(),
      JSON.stringify(Object.entries(storage).toSorted(([a], [b]) => a.localeCompare(b))),
      storage instanceof Storage,
      typeof storage.toString(),
      Object.hasOwn(storage, 'a'),
    ];
    for (const name in storage) if (Object.hasOwn(storage, name)) seen.push(typeof storage[name]);
    delete storage.a;
    storage.removeItem('b');
    seen.push(storage.length, storage.key(0), storage.key(1));
    storage.clear();
    seen.push(storage.length, storage.getItem('đã học'));
    return seen;
  };
  window.localStorage.clear();
  const expected = ways(window.localStorage);
  expect(ways(start().storage)).toEqual(expected);
  expect(ways(createSessionStorage())).toEqual(expected);
});

it('finds what was kept, and tells only what has really changed', () => {
  const { memory, onChange, storage } = start({ 'l:theme': 'dark', 'f:box': '{"value":true}' });
  expect([storage.theme, storage.length, storage.getItem('box')]).toEqual(['dark', 1, null]);
  storage.theme = 'dark';
  expect(onChange).not.toHaveBeenCalled();
  storage.theme = 'light';
  storage.setItem('step', '1');
  expect(memory.changes()).toEqual({ 'l:theme': 'light', 'l:step': '1' });
  memory.noteSaved(memory.changes());
  storage.clear();
  expect(memory.changes()).toEqual({ 'l:theme': null, 'l:step': null });
  // What the page has not kept there is none of its business.
  expect(memory.get('f:box')).toBe('{"value":true}');
});

it('a page that has read everything at its start does not take away what another computer has added', () => {
  const { memory, storage } = start({ 'l:map': '{"a":true}' });
  const page = JSON.parse(storage.map) as Record<string, boolean>;
  expect(memory.takeIn({ 'l:map': '{"a":true,"b":true}' })).toEqual(['l:map']);
  expect(memory.changes()).toEqual({});
  // It knows nothing of b, and writes down what it knows.
  storage.map = JSON.stringify({ ...page, c: true });
  expect(JSON.parse(storage.map)).toEqual({ a: true, b: true, c: true });
  storage.map = JSON.stringify({ c: true });
  // By now it has read b. So that is gone because it was unticked here.
  expect(JSON.parse(storage.map)).toEqual({ c: true });
});

it('brings both together when both have changed something', () => {
  const { memory, storage } = start({ 'l:map': '{}' });
  storage.map = '{"here":true}';
  storage.own = '1';
  expect(memory.takeIn({ 'l:map': '{"there":true}', 'l:new': 'x' }).toSorted()).toEqual(['l:map', 'l:new']); // prettier-ignore
  expect(memory.changes()).toEqual({ 'l:map': '{"there":true,"here":true}', 'l:own': '1' });
});

it('notes what the page writes, but not when it only writes down the time', () => {
  const { storage, onWrite, hasRead } = start({ 'l:seen': '2027-01-02T03:04:05Z' });
  storage.seen = '2027-01-03T10:00:00Z';
  storage.at = '1798835231000';
  storage.at = '1798835239999';
  storage.done = '[1]';
  storage.done = '[1]';
  storage.removeItem('done');
  expect(onWrite.mock.calls.map(([name, text]) => [name, text])).toEqual([
    ['at', '1798835231000'],
    ['done', '[1]'],
    ['done', undefined],
  ]);
  expect(hasRead('missing')).toBe(false);
  storage.getItem('missing');
  expect(hasRead('missing')).toBe(true);
});

it('takes the place for another day for the same one', () => {
  const { storage, hasRead } = start();
  for (const [today, yesterday] of [
    ['habits-2027-01-02', 'habits-2027-01-01'],
    ['2/1/2027', '31/12/2026'],
    [
      `done ${new Date(2027, 0, 2).toDateString()}`,
      `done ${new Date(2026, 11, 31).toDateString()}`,
    ],
  ] as const) {
    storage.getItem(today);
    expect(hasRead(yesterday), yesterday).toBe(true);
  }
  expect(hasRead('habits')).toBe(false);
  storage.getItem('roadmap-v2');
  expect(hasRead('roadmap-v1')).toBe(false);
});

it('does not take its own change for one of somebody else when only the answer was lost', () => {
  const { memory, storage } = start();
  storage.step = '1';
  memory.noteSent(memory.changes());
  // He has unticked it again, and the page takes its name away for that.
  delete storage.step;
  expect(memory.changes()).toEqual({});
  expect(memory.takeIn({ 'l:step': '1' })).toEqual([]);
  expect(storage.getItem('step')).toBeNull();
  expect(memory.changes()).toEqual({ 'l:step': null });
});

it('another computer that has only noted the time has nothing new', () => {
  const { memory, storage } = start({ 'l:plan': '{"a":1,"at":1798835231000}' });
  expect(memory.takeIn({ 'l:plan': '{"a":1,"at":1798835299999}' })).toEqual([]);
  expect(storage.plan).toBe('{"a":1,"at":1798835299999}');
});
