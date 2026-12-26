import { beforeEach, describe, expect, it } from 'vitest';
import { startProgram, type Program } from '../testing/program';
import type { QuestionAnswer, QuestionDetail, ReviewAnswer } from './schema';

let program: Program;
let id: string;
beforeEach(async () => {
  program = await startProgram();
  id = await program.create('/questions', {
    title: 'What is Redis?',
    answer: { markdown: 'A store in memory' },
  });
});

const question = () => program.ask<QuestionDetail>('GET', `/questions/${id}`);
const review = (confidence: number) =>
  program.ask<ReviewAnswer>('POST', `/questions/${id}/reviews`, { confidence });
const titles = async (query: string) =>
  (
    await program.ask<{ items: QuestionAnswer[] }>('GET', `/questions?sort=title&${query}`)
  ).items.map(({ title }) => title);

it('is read with its answer, its reviews and its concepts', async () => {
  const redis = await program.create('/concepts', { title: 'Redis' });
  await program.ask('PATCH', `/questions/${id}`, { conceptIds: [redis] });
  await review(3);
  expect(await question()).toMatchObject({
    confidence: 3,
    reviewCount: 1,
    answer: { markdown: 'A store in memory\n', owner: { type: 'question', id } },
    reviews: [{ confidence: 3, previousConfidence: null }],
    concepts: [{ id: redis, title: 'Redis' }],
  });
});

it('has links to where it comes from, which keep their id when they are sent again', async () => {
  const source = { title: 'LeetCode 146', url: 'https://leetcode.com/problems/lru-cache' };
  const change = (references: object[]) =>
    program.ask<QuestionAnswer>('PATCH', `/questions/${id}`, { references });
  const [first] = (await change([source])).references;
  expect(first).toMatchObject(source);
  await change([{ title: 'Article', url: 'https://example.com' }, first!]);
  expect((await question()).references).toMatchObject([{ title: 'Article' }, first!]);
});

describe('a review', () => {
  it('sets the confidence, also when it is corrected or taken back', async () => {
    await review(2);
    const second = await review(5);
    expect(second).toMatchObject({ confidence: 5, previousConfidence: 2 });
    expect(await question()).toMatchObject({ confidence: 5, reviewCount: 2 });

    await program.ask('PATCH', `/reviews/${second.id}`, { confidence: 4 });
    expect(await question()).toMatchObject({ confidence: 4, reviewCount: 2 });

    await program.ask('DELETE', `/reviews/${second.id}`);
    expect(await question()).toMatchObject({ confidence: 2, reviewCount: 1 });
  });

  it('is deleted with its question', async () => {
    const { id: reviewId } = await review(2);
    expect(await program.ask('DELETE', `/questions/${id}`)).toMatchObject({
      deleted: expect.arrayContaining([{ type: 'review', id: reviewId }]),
    });
    expect((await question()).error?.code).toBe('not_found');
  });
});

it('is found by how well the user could answer', async () => {
  const good = await program.create('/questions', { title: 'Good' });
  const weak = await program.create('/questions', { title: 'Weak' });
  await program.ask('POST', `/questions/${good}/reviews`, { confidence: 4 });
  await program.ask('POST', `/questions/${weak}/reviews`, { confidence: 2 });
  expect(await titles('needsPractice=true')).toEqual(['Weak', 'What is Redis?']);
  expect(await titles('confidence=0')).toEqual(['What is Redis?']);
  expect(await titles('confidence=2,4')).toEqual(['Good', 'Weak']);
  expect(await titles('answer=with')).toEqual(['What is Redis?']);
  expect(await titles('notReviewedForDays=30')).toEqual(['What is Redis?']);
});
