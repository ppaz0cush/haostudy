import { describe, expect, it } from 'vitest';
import { SHORTCUTS } from './registry';

const SOURCES = Object.entries(
  import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
).filter(([path]) => !/\.test\.tsx?$/.test(path));

/**
 * "rate" is written as a range for the reader, and RecallRating.tsx binds each of the numbers. The browser binds the keys of
 * the clipboard, see `useClipboard`.
 */
const NOT_BOUND_BY_NAME = ['rate', 'boardCopy', 'boardPaste'];

describe('keyboard shortcuts', () => {
  it('has something to do for every shortcut that the help promises', () => {
    const forgotten = Object.keys(SHORTCUTS).filter(
      (name) =>
        !NOT_BOUND_BY_NAME.includes(name) &&
        !SOURCES.some(([, source]) => new RegExp(`SHORTCUTS\\.${name}\\b`).test(source)),
    );
    expect(forgotten).toEqual([]);
  });
});
