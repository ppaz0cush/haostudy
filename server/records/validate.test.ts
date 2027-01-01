import { expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import { ApiError } from '../http/errors';
import { requireValid } from './validate';

const T = '2026-01-02T03:04:05.678Z';
const topic = (id: string, patch: object = {}): RecordChange => ({
  table: 'topics',
  id,
  value: {
    id,
    name: id,
    description: '',
    color: 'red',
    parentId: null,
    fundamentalConceptIds: [],
    order: 0,
    createdAt: T,
    updatedAt: T,
    ...patch,
  },
});

it('names every record that cannot be stored, and why', () => {
  const changes = [
    topic('good'),
    topic('color', { color: 'invisible' }),
    topic('other', { id: 'another' }),
    topic('cut', { description: 'The rest \0 would be missing in a backup' }),
    topic('long', { description: 'á'.repeat(1_000_000) }),
    // Each of these needs six bytes in JSON.
    topic('large', { description: '\u0001'.repeat(400_000) }),
    topic('fits', { description: 'x'.repeat(400_000) }),
  ];
  let failure: unknown;
  try {
    requireValid(changes, Infinity);
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(ApiError);
  expect((failure as ApiError).details).toEqual({
    refused: [
      { table: 'topics', id: 'color', reason: expect.stringContaining('color: ') as string },
      { table: 'topics', id: 'other', reason: 'id: not the id of the change' },
      { table: 'topics', id: 'cut', reason: 'A text contains the character U+0000' },
      ...['long', 'large'].map((id) => ({
        table: 'topics',
        id,
        reason: expect.stringContaining('larger than 1.9 MB') as string,
      })),
    ],
  });
  expect(() => requireValid([topic('good')], 1000)).not.toThrow();
});
