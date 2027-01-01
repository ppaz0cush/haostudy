import { expect, it } from 'vitest';
import { formatSize, reasonOf } from './format';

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

it('says why something failed in a sentence that another one can follow', () => {
  const reasons = [
    new Error('The server is not reachable'),
    new Error('This file is not a HaoStudy backup.'),
    new TypeError(''),
    'stopped',
  ];
  expect(reasons.map(reasonOf)).toEqual([
    'The server is not reachable.',
    'This file is not a HaoStudy backup.',
    'TypeError.',
    'stopped.',
  ]);
});
