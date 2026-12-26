import { expect, it } from 'vitest';
import { formatClock, formatDuration, formatSize, reasonOf } from './format';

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

it('shows the time that has passed like a clock, and how long something took in words', () => {
  const times = [0, 65.9, 2700, 3600, 5405];
  expect(times.map(formatClock)).toEqual(['0:00', '1:05', '45:00', '1:00:00', '1:30:05']);
  expect(times.map(formatDuration)).toEqual([
    'under 1 min',
    '1 min',
    '45 min',
    '1 h',
    '1 h 30 min',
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
