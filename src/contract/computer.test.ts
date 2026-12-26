import { expect, it } from 'vitest';
import { computerStatus } from './computer';

it('reads what every version so far has said, because a page can be newer or older than the program that answers', () => {
  // When the status grows, what is new needs a default. Never change this one, add another.
  const first = {
    backup: {
      last: { at: '2026-12-26T05:38:41.432Z', folder: 'C:\\Backups' },
      problem: null,
      second: { folder: 'C:\\OneDrive', at: null, problem: 'The folder does not exist.' },
    },
    version: {
      current: 'b178d1e7cbb6bfd5d29fcf03115b9a377f9e66e6',
      newest: {
        commit: '674d4ae1cf791ead0ce3c4b0cc780c6ec8c95d20',
        news: [{ kind: 'feat', text: 'cards can be arranged in columns' }],
        isDeclined: false,
      },
      before: { committedAt: '2026-12-26T12:37:13+07:00', isCompatible: true },
      isChanging: false,
      problem: {
        title: 'It did not work',
        description: 'You go on as before.',
        reason: 'No space',
      },
    },
  };
  expect(computerStatus.parse(first)).toMatchObject(first);
  expect(computerStatus.parse({ ...first, version: null })).toMatchObject({ version: null });
});
