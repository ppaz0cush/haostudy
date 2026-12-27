import { expect, it } from 'vitest';
import type { QuestionView } from '@/domain';
import { startProgram } from '../testing/program';

it('programs can read what the user looks at often', async () => {
  const program = await startProgram();
  const dates = {
    createdAt: '2026-01-02T03:04:05.678Z',
    updatedAt: '2026-01-02T03:04:05.678Z',
  };
  const filter: QuestionView['filter'] = {
    text: '',
    topicIds: [],
    topicMatch: 'empty',
    conceptIds: [],
    conceptMatch: 'none',
    statuses: [],
    priorities: ['high'],
    confidences: [0, 1],
    notReviewedForDays: 14,
    answer: 'any',
    archived: false,
    advanced: {
      combinator: 'and',
      rules: [{ field: 'reviewed', operator: 'none', value: [7], muted: false }],
    },
  };
  await program.store([
    {
      table: 'savedViews',
      id: 'viw_1',
      value: {
        id: 'viw_1',
        scope: 'questions',
        name: 'Still weak',
        filter,
        layout: {
          sorting: [],
          hiddenColumns: [],
          columnOrder: [],
          columnWidths: {},
          groupBy: null,
        },
        subpageIds: [],
        order: 1,
        ...dates,
      },
    },
  ]);
  expect(await program.ask('GET', '/views')).toEqual({
    items: [
      {
        id: 'viw_1',
        version: expect.any(String),
        name: 'Still weak',
        of: 'questions',
        subpageIds: [],
        filter,
        ...dates,
      },
    ],
    total: 1,
    next: null,
  });
});
