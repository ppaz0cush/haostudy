import { expect, it, vi } from 'vitest';
import { createPersistedStore } from './persisted-store';

it('goes on working when the storage of the browser is full', () => {
  const store = createPersistedStore('test', { count: 0 });
  store.setState({ count: 1 });
  expect(localStorage.getItem('haostudy:test')).toContain('"count":1');

  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new Error('quota exceeded');
  });
  expect(() => store.setState({ count: 2 })).not.toThrow();
  expect(store.getState()).toEqual({ count: 2 });
  full.mockRestore();
  warn.mockRestore();
});
