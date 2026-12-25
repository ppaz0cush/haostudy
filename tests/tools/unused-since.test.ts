import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { noteUnused } from '../../tools/data/unused-since.ts';
import { temporaryFolder } from './temporary-data.ts';

const day = (number: number) => new Date(Date.UTC(2026, 11, number));

it('remembers since when nothing uses a file, and forgets it when it is used again', () => {
  const folder = temporaryFolder();
  mkdirSync(folder.state);
  noteUnused(folder, ['att_1', 'att_2'], day(1));
  expect(noteUnused(folder, ['att_1', 'att_3'], day(5))).toEqual(
    new Map([
      ['att_1', day(1)],
      ['att_3', day(5)],
    ]),
  );
  expect(noteUnused(folder, ['att_2'], day(9)).get('att_2')).toEqual(day(9));
});

it('begins again when the note cannot be read', () => {
  const folder = temporaryFolder();
  mkdirSync(folder.state);
  for (const text of ['{"att_1": "2026-12', '{"att_1": "long ago"}']) {
    writeFileSync(join(folder.state, 'unused-since.json'), text);
    expect(noteUnused(folder, ['att_1'], day(9)).get('att_1')).toEqual(day(9));
  }
});
