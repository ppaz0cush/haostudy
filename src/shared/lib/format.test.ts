import { expect, it } from 'vitest';
import { formatSize } from './format';

it('says how large something is in the unit that people use for it', () => {
  expect([0, 1, 1000, 34_200, 4_160_000, 500_000_000, 10_000_000_000].map(formatSize)).toEqual([
    '0 kB',
    '1 kB',
    '1 kB',
    '35 kB',
    '4.2 MB',
    '500 MB',
    '10 GB',
  ]);
});
