import { beforeEach, expect, it } from 'vitest';
import { startProgram, type Program } from '../testing/program';
import { attempt, text } from '../testing/records';
import type { QuestionDetail, ReviewAnswer } from './schema';

let program: Program;
let id: string;
let review: ReviewAnswer;
beforeEach(async () => {
  program = await startProgram();
  id = await program.create('/questions', {
    title: 'Design Ticketmaster',
    answer: { markdown: 'Reserve seats for ten minutes' },
  });
  review = await program.ask<ReviewAnswer>('POST', `/questions/${id}/reviews`, { confidence: 2 });
  await program.store([
    text('doc_atm_1', 'I would lock the zebra'),
    attempt('atm_1', { questionId: id, documentId: 'doc_atm_1', reviewId: review.id }),
  ]);
});

const attempts = async () =>
  (await program.ask<{ items: object[] }>('GET', `/questions/${id}/attempts`)).items;

it('an attempt can be read, so that somebody can compare it with the answer', async () => {
  expect(await attempts()).toMatchObject([
    { id: 'atm_1', documentId: 'doc_atm_1', reviewId: review.id, plannedMinutes: 45, seconds: 600 },
  ]);
  const document = {
    id: 'doc_atm_1',
    markdown: 'I would lock the zebra\n',
    owner: { type: 'attempt', id: 'atm_1', title: 'Design Ticketmaster' },
  };
  expect(await program.ask('GET', '/documents/atm_1')).toMatchObject(document);
  expect(await program.ask('GET', '/documents/doc_atm_1')).toMatchObject(document);
  expect((await program.ask<QuestionDetail>('GET', `/questions/${id}`)).answer).toMatchObject({
    markdown: 'Reserve seats for ten minutes\n',
    owner: { type: 'question', id },
  });
});

it('no program can write in an attempt', async () => {
  for (const address of ['atm_1', 'doc_atm_1']) {
    expect(
      await program.ask('POST', `/documents/${address}/blocks`, { markdown: 'Better' }),
    ).toMatchObject({ error: { code: 'forbidden' } });
  }
});

it('the search does not find an attempt', async () => {
  const find = (query: string) => program.ask<{ total: number }>('GET', `/search?query=${query}`);
  expect(await find('ten minutes')).toMatchObject({ total: 1 });
  expect(await find('zebra')).toMatchObject({ total: 0 });
});

it('an attempt stays without its review, and goes with its question', async () => {
  await program.ask('DELETE', `/reviews/${review.id}`);
  expect(await attempts()).toMatchObject([{ id: 'atm_1', reviewId: null }]);
  await program.ask('DELETE', `/questions/${id}`);
  // The text stays, as that of a question does, for whoever brings the question back.
  expect(await program.ask('GET', '/documents/doc_atm_1')).toMatchObject({ owner: null });
});
