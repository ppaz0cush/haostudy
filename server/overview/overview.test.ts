import { expect, it } from 'vitest';
import type { TableName } from '@/contract';
import { startProgram } from '../testing/program';
import type { Overview } from './schema';

/** Where the overview tells about each kind of record. For a new kind, the compiler asks here. */
const TOLD: Record<TableName, keyof Overview | keyof Overview['counts'] | 'not here'> = {
  topics: 'topics',
  subpages: 'not here',
  concepts: 'concepts',
  relationshipTypes: 'connectionKinds',
  relationships: 'connections',
  boards: 'boards',
  boardFrames: 'not here',
  boardNodes: 'not here',
  questions: 'questions',
  questionReviews: 'not here',
  attempts: 'not here',
  savedViews: 'not here',
  templates: 'not here',
  documents: 'not here',
  drawings: 'drawings',
  attachments: 'files',
  fields: 'not here',
  choices: 'not here',
  folders: 'not here',
  tableViews: 'not here',
  practiceResults: 'not here',
};

it('tells about every kind of record', async () => {
  const program = await startProgram();
  const { meaning: _, counts, ...lists } = await program.ask<Overview>('GET', '/overview');
  const told = Object.keys({ ...counts, ...lists }).filter((name) => !name.startsWith('archived'));
  expect(new Set(told)).toEqual(
    new Set(Object.values(TOLD).filter((place) => place !== 'not here')),
  );
});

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
