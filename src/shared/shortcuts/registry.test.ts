import { describe, expect, it } from 'vitest';
import { SHORTCUTS } from './registry';

const SOURCES = Object.entries(
  import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
).filter(([path]) => !/\.test\.tsx?$/.test(path));

/** The numbers, of which PracticeConcept.tsx binds each, and the key that MissedField.tsx has to itself. */
const NOT_BOUND_BY_NAME = ['rateResult', 'leaveMissed'];

const textOf = (file: string) => SOURCES.find(([path]) => path.endsWith(file))![1];
const CANVASES = Object.entries({ graph: '/GraphEditor.tsx', map: '/MindmapEditor.tsx' });

/** What the event calls a key, where that is something else. */
const KEY_NAMES: Record<string, string> = { tab: 'Tab', enter: 'Enter', f2: 'F2', space: ' ' };

/** A canvas looks at the keys itself. */
const isBoundByCanvas = (name: string, keys: string) =>
  CANVASES.some(
    ([prefix, file]) =>
      name.startsWith(prefix) &&
      keys
        .split(' or ')
        .every((key) =>
          [key, KEY_NAMES[key] ?? key].some((one) => textOf(file).includes(`'${one}'`)),
        ),
  );

describe('keyboard shortcuts', () => {
  it('has something to do for every shortcut that the help promises', () => {
    const forgotten = Object.entries(SHORTCUTS).filter(
      ([name, { keys }]) =>
        !NOT_BOUND_BY_NAME.includes(name) &&
        !isBoundByCanvas(name, keys) &&
        !SOURCES.some(([, source]) => new RegExp(`SHORTCUTS\\.${name}\\b`).test(source)),
    );
    expect(forgotten.map(([name]) => name)).toEqual([]);
  });
});
