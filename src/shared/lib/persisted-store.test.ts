import { beforeEach, expect, it, vi } from 'vitest';
import { createPersistedStore, inParts, z } from './persisted-store';

beforeEach(() => localStorage.clear());

const remember = (text: string) => localStorage.setItem('haostudy:tech:test', text);
const createStore = () =>
  createPersistedStore('test', {
    mode: z.enum(['light', 'dark']).catch('light'),
    width: z.number().catch(240),
    layout: inParts<{ columns: string[]; group: string | null }>(
      { columns: z.array(z.string()), group: z.string().nullable() },
      { columns: ['title'], group: null },
    ),
  });
const initial = { mode: 'light', width: 240, layout: { columns: ['title'], group: null } };

it.each([
  ['nothing', '', initial],
  ['text that is no JSON', '{"state":{"mode":"da', initial],
  ['something else', '[1,2]', initial],
  ['no state', '{"version":1}', initial],
  ['a state that is no object', '{"state":"dark","version":1}', initial],
  ['a missing key', '{"state":{"mode":"dark"},"version":1}', { ...initial, mode: 'dark' }],
  [
    'a value of another type',
    '{"state":{"mode":"dark","width":"wide"},"version":1}',
    { ...initial, mode: 'dark' },
  ],
  [
    'a value this version does not know',
    '{"state":{"mode":"sepia","width":300},"version":1}',
    { ...initial, width: 300 },
  ],
  [
    'a key this version does not know',
    '{"state":{"width":300,"height":2},"version":1}',
    { ...initial, width: 300 },
  ],
  [
    'an object that is right in parts',
    '{"state":{"layout":{"columns":null,"group":"topic","zoom":2}},"version":1}',
    { ...initial, layout: { columns: ['title'], group: 'topic' } },
  ],
])('starts with what is usable when it finds %s', (_, text, expected) => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  remember(text);
  expect(createStore().getState()).toEqual(expected);
  error.mockRestore();
});

it('goes on working when the storage of the browser is full', () => {
  const store = createStore();
  store.setState({ width: 1 });
  expect(localStorage.getItem('haostudy:tech:test')).toContain('"width":1');

  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new Error('quota exceeded');
  });
  expect(() => store.setState({ width: 2 })).not.toThrow();
  expect(store.getState().width).toBe(2);
  full.mockRestore();
  warn.mockRestore();
});
