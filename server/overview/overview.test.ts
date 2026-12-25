import { expect, it } from 'vitest';
import { startProgram } from '../testing/program';
import type { Overview } from './schema';

it('counts what is not archived for every topic', async () => {
  const program = await startProgram();
  const caching = await program.create('/topics', { name: 'Caching' });
  const empty = await program.create('/topics', { name: 'Empty' });
  const topicIds = [caching];
  await program.create('/concepts', { title: 'A', topicIds });
  const old = await program.create('/concepts', { title: 'B', topicIds });
  await program.ask('PATCH', `/concepts/${old}`, { archived: true });
  for (const [title, confidence] of [
    ['weak', 3],
    ['good', 4],
    ['not rated', null],
  ] as const) {
    const id = await program.create('/questions', { title, topicIds });
    if (confidence) await program.ask('POST', `/questions/${id}/reviews`, { confidence });
  }

  expect(await program.ask<Overview>('GET', '/overview')).toMatchObject({
    counts: { concepts: 2, archivedConcepts: 1, questions: 3, archivedQuestions: 0, boards: 0 },
    topics: [
      {
        id: caching,
        concepts: 1,
        questions: 3,
        needsPractice: 2,
        notRated: 1,
        lastReviewedAt: expect.any(String),
      },
      { id: empty, concepts: 0, questions: 0, needsPractice: 0, lastReviewedAt: null },
    ],
    connectionKinds: [{ id: 'rlt_related', name: 'related to', directed: false }],
  });
});
